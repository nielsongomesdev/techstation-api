import { Prisma } from '@prisma/client'
import { OrderFilters, CreateOrder, UpdateOrder } from '../types'
import { prisma } from '../utils/prisma'
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors'

export interface OrderActor {
  userId: number
  isAdmin: boolean
}

const ORDER_NOT_FOUND_MESSAGE = 'Pedido não encontrado'

async function findOrderForActor(id: number, actor: OrderActor) {
  const order = await prisma.order.findUnique({
    where: { id },
  })

  if (!order || (!actor.isAdmin && order.userId !== actor.userId)) {
    throw new NotFoundError(ORDER_NOT_FOUND_MESSAGE)
  }

  return order
}

export async function getOrders(filters: OrderFilters = {}, actor: OrderActor) {
  const page = filters.page || 1
  const limit = filters.limit || 10
  const skip = (page - 1) * limit

  const where: Prisma.OrderWhereInput = {}

  if (filters.status) {
    where.status = filters.status
  }

  if (!actor.isAdmin) {
    where.userId = actor.userId
  } else if (filters.userId) {
    where.userId = filters.userId
  }

  if (filters.startDate || filters.endDate) {
    where.createdAt = {
      gte: filters.startDate ? new Date(filters.startDate) : undefined,
      lte: filters.endDate ? new Date(filters.endDate) : undefined,
    }
  }

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        items: {
          include: {
            product: {
              include: {
                category: true,
              },
            },
          },
        },
      },
    }),
    prisma.order.count({ where }),
  ])

  return {
    data: orders,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  }
}

export async function getOrderById(id: number, actor: OrderActor) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          cpf: true,
          phone: true,
        },
      },
      items: {
        include: {
          product: {
            include: {
              category: true,
            },
          },
        },
      },
    },
  })

  if (!order || (!actor.isAdmin && order.userId !== actor.userId)) {
    throw new NotFoundError(ORDER_NOT_FOUND_MESSAGE)
  }

  return order
}

export async function createOrder(data: CreateOrder, actor: OrderActor) {
  const quantityByProductId = new Map<number, number>()

  for (const item of data.items) {
    quantityByProductId.set(item.productId, (quantityByProductId.get(item.productId) ?? 0) + item.quantity)
  }

  const productIds = [...quantityByProductId.keys()]
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
  })

  if (products.length !== productIds.length) {
    const foundIds = products.map(p => p.id)
    const missingIds = productIds.filter(id => !foundIds.includes(id))
    throw new NotFoundError(`Produto(s) com ID ${missingIds.join(', ')} não encontrado(s)`)
  }

  const productMap = new Map(products.map(p => [p.id, p]))

  let calculatedTotal = new Prisma.Decimal(0)

  for (const item of data.items) {
    const product = productMap.get(item.productId)!

    if (!product.active) {
      throw new BadRequestError(`Produto ${product.name} está inativo`)
    }

    const productSizes = Array.isArray(product.sizes) ? product.sizes : []
    if (productSizes.length > 0) {
      if (!item.size) {
        throw new BadRequestError(`Produto ${product.name} requer seleção de tamanho`)
      }
      if (!productSizes.includes(item.size)) {
        throw new BadRequestError(`Tamanho ${item.size} não disponível para ${product.name}`)
      }
    }

    calculatedTotal = calculatedTotal.add(product.price.mul(item.quantity))
  }

  for (const [productId, quantity] of quantityByProductId) {
    const product = productMap.get(productId)!

    if (product.stock < quantity) {
      throw new ConflictError(
        `Estoque insuficiente para ${product.name}. Disponível: ${product.stock}, solicitado: ${quantity}`
      )
    }
  }

  return prisma.$transaction(async (tx) => {
    for (const [productId, quantity] of quantityByProductId) {
      const updated = await tx.product.updateMany({
        where: { id: productId, active: true, stock: { gte: quantity } },
        data: { stock: { decrement: quantity } },
      })

      if (updated.count !== 1) {
        throw new ConflictError(`Estoque insuficiente para ${productMap.get(productId)!.name}`)
      }
    }

    return tx.order.create({
      data: {
        userId: actor.userId,
        total: calculatedTotal,
        status: 'PENDING',
        shippingAddress: data.shippingAddress as unknown as Prisma.InputJsonObject,
        paymentMethod: data.paymentMethod,
        items: {
          create: data.items.map(item => ({
            productId: item.productId,
            price: productMap.get(item.productId)!.price,
            quantity: item.quantity,
            size: item.size,
          })),
        },
      },
    })
  })
}

export async function updateOrder(id: number, data: UpdateOrder, actor: OrderActor) {
  const existingOrder = await findOrderForActor(id, actor)

  if (!actor.isAdmin) {
    if (data.status !== undefined) {
      throw new ForbiddenError('Apenas administradores podem alterar o status do pedido')
    }

    if (existingOrder.status !== 'PENDING') {
      throw new ConflictError('O endereço só pode ser alterado enquanto o pedido está pendente')
    }
  }

  const updatedOrder = await prisma.order.update({
    where: { id },
    data: {
      status: data.status,
      shippingAddress: data.shippingAddress as unknown as Prisma.InputJsonObject | undefined,
    },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          cpf: true,
          phone: true,
        },
      },
      items: {
        include: {
          product: {
            include: {
              category: true,
            },
          },
        },
      },
    },
  })

  return updatedOrder
}

export async function cancelOrder(id: number, actor: OrderActor) {
  const existingOrder = await findOrderForActor(id, actor)

  if (existingOrder.status === 'CANCELLED') {
    throw new ConflictError('Pedido já está cancelado')
  }

  if (existingOrder.status === 'DELIVERED') {
    throw new ConflictError('Não é possível cancelar um pedido já entregue')
  }

  const cancelledOrder = await prisma.order.update({
    where: { id },
    data: { status: 'CANCELLED' },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
      items: {
        include: {
          product: {
            include: {
              category: true,
            },
          },
        },
      },
    },
  })

  return cancelledOrder
}
