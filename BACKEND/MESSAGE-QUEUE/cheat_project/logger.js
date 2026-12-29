import { Producer, stringSerializers } from '@platformatic/kafka'

const producer = new Producer({
    clientId: 'shop',
    bootstrapBrokers: ['kafka:19092'],
    serializers: stringSerializers
})

export async function log(service, level, message) {
    const line = { service, level, message, time: new Date().toISOString() }

    try {
        await producer.send({
            messages: [{ topic: 'logs', key: service, value: JSON.stringify(line) }]
        })
    } catch (error) {
        console.dir(error, { depth: null })
    }
}
