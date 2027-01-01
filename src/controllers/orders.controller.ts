import { FastifyRequest, FastifyReply } from 'fastify'
import { orderFiltersSchema, createOrderSchema, updateOrderSchema, idParamSchema } from '../utils/validators'
import { getOrders, getOrderById, createOrder, updateOrder, cancelOrder, OrderActor } from '../services/orders.service'

const getActor = (request: FastifyRequest): OrderActor => ({
  userId: request.user.id,
  isAdmin: request.user.role === 'ADMIN',
})

export async function listOrders(request: FastifyRequest, reply: FastifyReply) {
  const filters = orderFiltersSchema.parse(request.query)

  const orders = await getOrders(filters, getActor(request))
  reply.status(200).send(orders)
}

export async function getOrder(request: FastifyRequest, reply: FastifyReply) {
  const { id } = idParamSchema.parse(request.params)

  const order = await getOrderById(id, getActor(request))
  reply.status(200).send(order)
}

export async function createNewOrder(request: FastifyRequest, reply: FastifyReply) {
  const data = createOrderSchema.parse(request.body)

  const order = await createOrder(data, getActor(request))
  reply.status(201).send({
    message: 'Pedido criado com sucesso',
    orderId: order.id,
  })
}

export async function updateExistingOrder(request: FastifyRequest, reply: FastifyReply) {
  const { id } = idParamSchema.parse(request.params)
  const data = updateOrderSchema.parse(request.body)

  const order = await updateOrder(id, data, getActor(request))
  reply.status(200).send(order)
}

export async function deleteExistingOrder(request: FastifyRequest, reply: FastifyReply) {
  const { id } = idParamSchema.parse(request.params)

  await cancelOrder(id, getActor(request))
  reply.status(200).send({
    message: 'Pedido cancelado com sucesso',
  })
}
