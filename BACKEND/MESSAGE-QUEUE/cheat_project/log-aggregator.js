import { Consumer, stringDeserializers } from '@platformatic/kafka'

const consumer = new Consumer({
    clientId: 'log-aggregator',
    groupId: process.env.GROUP || 'log-aggregator',
    bootstrapBrokers: ['localhost:9092'],
    deserializers: stringDeserializers
})

const stream = await consumer.consume({ topics: ['logs'], mode: 'committed', fallbackMode: 'earliest' })

process.on('SIGINT', async () => {
    await consumer.close(true)
    process.exit(0)
})

for await (const message of stream) {
    const line = JSON.parse(message.value)

    console.log(`[partition ${message.partition} offset ${message.offset}]`, line.time, line.level, line.service, '-', line.message)
}
