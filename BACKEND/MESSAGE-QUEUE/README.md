# Cheat sheet for Kafka

## Kafka

### Preamble

Apache Kafka is a distributed event store and stream-processing platform. It is
an open-source system developed by the Apache Software Foundation written in
Java and Scala. The project aims to provide a unified, high-throughput,
low-latency platform for handling real-time data feeds.

Said more simply: it's a message broker, some applications write messages into
it, others read them, and they never talk to each other directly. The thing to
remember is that Kafka keeps the messages on its disk after they are read, so
they can be read again, by someone else or later, that's what makes it
different from a simple queue.

Why do we need it ? In a shop made of several services, the `cart` calls the
`payment` directly, so if the `payment` is down or slow, the `cart` is too, and
each service has to know all the others. With a broker, the `cart` only drops a
message and moves on, the one who needs it reads it when it wants, even later,
and many readers can read the same message. The price is one more server to
run, and a message that is read later is not an answer: you don't know right
away if it worked. That's why into this workshop the `cart` still calls the
`payment` directly, it needs the answer now, and we use Kafka for what can wait:
the logs.

In this workshop we will launch a Kafka with Docker, create a topic with
the tools that come with it, then create a fake shop of 3
micro-services in `Node.JS` (`items`, `cart` and `payment`) that send all their
logs into a `logs` topic, and one `log-aggregator` that reads them all in one
place.

### Workshop

Let's look into the [Docker Hub page of Kafka](https://hub.docker.com/r/apache/kafka)
and let's find the command, if you look to the "Quick start" part you can see:

```shell
docker run -d --name broker apache/kafka:latest
```

It works, tho we don't want to remember this command (you can remove this one
with `docker rm -f broker`), the port is not reachable from our machine, and the
default configuration only works for the tools inside its own container. Same
page, the "Overriding the default broker configuration" part gives us a
`docker-compose.yml` with everything that we have to write (if you override
*any* configuration, *none* of the defaults is used), let's keep what we need
into our `compose.yml`:

```yaml
services:
  kafka:
    image: apache/kafka:4.4.0
    ports:
      - "127.0.0.1:9092:9092"
    environment:
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: broker,controller
      KAFKA_LISTENERS: PLAINTEXT://:19092,PLAINTEXT_HOST://:9092,CONTROLLER://:9093
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://kafka:19092,PLAINTEXT_HOST://localhost:9092
      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT,PLAINTEXT_HOST:PLAINTEXT
      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@localhost:9093
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: 0
      KAFKA_LOG_DIRS: /var/lib/kafka/data
    volumes:
      - kafka-data:/var/lib/kafka/data

volumes:
  kafka-data:
```

Each environment variable is a line of the configuration file, `KAFKA_` and the
name in capitals with `_` in place of the `.`: `KAFKA_ADVERTISED_LISTENERS` is
`advertised.listeners`. We will not overexplain every line, the node id, the
roles (`broker` stores the messages, `controller` manages the cluster, here the
same container does both) and the quorum are the basic ones of a Kafka alone.
The ones to know:

- `KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1`, Kafka wants 3 copies of the
  offsets of the consumers by default and we only have one server.
- `KAFKA_LOG_DIRS`, the folder where Kafka writes the messages, we put a volume
  on it so they survive the container.
- the listeners, Kafka listens on 3 ports and gives to the clients the address
  of `advertised.listeners`: `PLAINTEXT` on `19092` gives `kafka:19092` to our
  future containers, `PLAINTEXT_HOST` on `9092` gives `localhost:9092` to our
  machine (it's the port that we open, with `127.0.0.1` so the rest of the
  network can't reach it), and `CONTROLLER` on `9093` is for Kafka itself.

>[!WARNING]
>A Kafka client first asks the address that we give it the list of the Kafka
>servers, then it connects to the addresses that Kafka gives back. With only
>`localhost:9092` advertised, the shop answers very slowly, no log arrives into
>Kafka, and `docker compose logs cart` gives
>`NetworkError: Connection to localhost:9092 failed`: into the `cart` container
>`localhost` is the cart itself. That's why there are two addresses.

Now you can launch your Kafka !

```shell
docker compose up -d
```

>[!WARNING]
>Kafka needs about 3 seconds after `up -d` to accept connections. A command
>sent before prints
>`Connection to node -1 (localhost/127.0.0.1:9092) could not be established.
>Node may not be available.`
>and retries by itself, if it keeps repeating, wait a few seconds and launch
>the command again.

>[!NOTE]
>Kafka used to need a second tool, ZooKeeper, to run. Since the version `4`
>it's gone, Kafka manages itself (this mode is named KRaft), and this image runs
>everything into one container.

#### Create the topic

Everything we send to Kafka goes into a topic, let's read what the
[Kafka introduction](https://kafka.apache.org/intro) says about it:

>Events are organized and durably stored in topics. Very simplified, a topic is
>similar to a folder in a filesystem, and the events are the files in that
>folder. An example topic name could be “payments”.
>
>https://kafka.apache.org/intro

Kafka comes with its own tools, they are already into the container. The shop
will write into a `logs` topic, so let's create it:

```shell
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic logs --partitions 3
```

`--bootstrap-server` is the address of the Kafka to talk to, here we are into
its container so it's `localhost`. Then `--partitions 3` cuts our topic into 3
parts, named partitions, each message goes into only one of them. With several
partitions, several Kafka servers and several readers can share the work, here
we only have one server.

You can check what Kafka created:

```shell
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic logs
```

```txt
Topic: logs	TopicId: OrGUz9UEQxWB1JAAgqygbw	PartitionCount: 3	ReplicationFactor: 1	Configs: min.insync.replicas=1
	Topic: logs	Partition: 0	Leader: 1	Replicas: 1	Isr: 1	Elr: 	LastKnownElr: 
	Topic: logs	Partition: 1	Leader: 1	Replicas: 1	Isr: 1	Elr: 	LastKnownElr: 
	Topic: logs	Partition: 2	Leader: 1	Replicas: 1	Isr: 1	Elr: 	LastKnownElr: 
```

Our 3 partitions, `0`, `1` and `2`, all on the Kafka number `1` (the only one).

>[!NOTE]
>The same folder holds `kafka-console-producer.sh` and
>`kafka-console-consumer.sh`, to type messages and read them in a terminal. We
>will not use them, our Node.JS services are the producers and our aggregator
>is the consumer.

#### Define the shop

Initialize the Node.JS project creating the `package.json` and install
[Express](https://expressjs.com/) and a Kafka client:

```shell
npm init -y
npm pkg set type=module
npm i -E express@5.3.0 @platformatic/kafka@2.20.0
```

The `npm pkg set type=module` line lets us use `import`, the last one installs
Express and the Kafka client.

For the client we take [`@platformatic/kafka`](https://github.com/platformatic/kafka):
`kafkajs`, the famous one, has no release since 2023, and the Confluent one
needs to compile a native part that fails into a `node:26-alpine` image. The
`-E` writes the exact versions into the `package.json`, so the `npm i` of our
`Dockerfile` will install the same ones.

Each service of our shop will send its logs to Kafka, so let's look into the
README of the client how to send a message, if you look to the "Producer" part
you can see:

>```js
>import { Producer, stringSerializers } from '@platformatic/kafka'
>
>// Create a producer with string serialisers
>const producer = new Producer({
>  clientId: 'my-producer',
>  bootstrapBrokers: ['localhost:9092'],
>  serializers: stringSerializers
>})
>
>// Send messages
>await producer.send({
>  messages: [
>    {
>      topic: 'events',
>      key: 'user-123',
>      value: JSON.stringify({ name: 'John', action: 'login' }),
>      headers: { source: 'web-app' }
>    }
>  ]
>})
>```
>
>https://github.com/platformatic/kafka#producer

An address, a topic, a key and a value.
At the top of the project let's create a `logger.js` file, with a `log`
function that all our services will use:

```js
// logger.js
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
```

We've defined here a log line as a JSON with the service, the level (`info`,
`warn`, `error`), the message and the date, sent into the `logs` topic with the
name of the service as key, so each service keeps its order (more about it
just after).

The address is `kafka:19092`, our services will be into containers, and the
containers of a `compose.yml` find each other with the name of the service. We
will define this `19092` port just after.

If the sending fails, we only print the error: a log that can't be sent must
not break the payment of a client. The `{ depth: null }` asks to print the
whole error, Node.JS hides the deep parts by default.

Now the 3 services, first `items.js`, the catalog of the shop:

```js
// items.js
import express from 'express'
import { log } from './logger.js'

const app = express()
const port = process.env.PORT || 8080

const items = [
    { id: 1, name: 'keyboard', price: 30 },
    { id: 2, name: 'mouse', price: 15 },
    { id: 3, name: 'screen', price: 150 }
]

app.get('/items', async (req, res) => {
    await log('items', 'info', 'list of items asked')

    return res.status(200).json(items)
})

app.get('/items/:id', async (req, res) => {
    const item = items.find((item) => item.id === Number(req.params.id))

    if (!item) {
        await log('items', 'warn', `item ${req.params.id} not found`)

        return res.sendStatus(404)
    }

    await log('items', 'info', `item ${item.name} asked`)

    return res.status(200).json(item)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Then `cart.js`, it asks the item to the `items` service, and sends the total to
the `payment` service at the checkout:

```js
// cart.js
import express from 'express'
import { log } from './logger.js'

const app = express()
const port = process.env.PORT || 8080

let cart = []

app.use(express.json())

app.post('/cart', async (req, res) => {
    const answer = await fetch(`http://items:8080/items/${req.body?.id}`)

    if (!answer.ok) {
        await log('cart', 'warn', `item ${req.body?.id} can't be added`)

        return res.sendStatus(404)
    }

    const item = await answer.json()
    cart.push(item)

    await log('cart', 'info', `${item.name} added to the cart`)

    return res.status(201).json(cart)
})

app.post('/cart/checkout', async (req, res) => {
    const total = cart.reduce((sum, item) => sum + item.price, 0)

    const answer = await fetch('http://payment:8080/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: total })
    })

    if (!answer.ok) {
        await log('cart', 'error', `checkout of ${total}€ failed`)

        return res.sendStatus(402)
    }

    cart = []
    await log('cart', 'info', `checkout of ${total}€ done`)

    return res.sendStatus(200)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

And `payment.js`, a fake bank that refuses everything over `100€`:

```js
// payment.js
import express from 'express'
import { log } from './logger.js'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.post('/pay', async (req, res) => {
    const amount = req.body?.amount

    if (amount > 100) {
        await log('payment', 'error', `payment of ${amount}€ refused, the card limit is 100€`)

        return res.sendStatus(402)
    }

    await log('payment', 'info', `payment of ${amount}€ accepted`)

    return res.sendStatus(200)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

The data is only into the memory, it's a fake shop, everything is lost when a
service restarts.

Then one `Dockerfile` for the 3 of them:

```dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY *.js ./

EXPOSE 8080
```

There is no `CMD` at the end, the same image holds the 3 services, so it's the
`compose.yml` that will say which file to launch for each with `command`.
Let's add the 3 services between our `kafka` service and the `volumes` part,
here is the whole `compose.yml`:

```yaml
services:
  kafka:
    image: apache/kafka:4.4.0
    ports:
      - "127.0.0.1:9092:9092"
    environment:
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: broker,controller
      KAFKA_LISTENERS: PLAINTEXT://:19092,PLAINTEXT_HOST://:9092,CONTROLLER://:9093
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://kafka:19092,PLAINTEXT_HOST://localhost:9092
      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT,PLAINTEXT_HOST:PLAINTEXT
      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@localhost:9093
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: 0
      KAFKA_LOG_DIRS: /var/lib/kafka/data
    volumes:
      - kafka-data:/var/lib/kafka/data

  items:
    build: .
    command: node items.js
    ports:
      - "8101:8080"

  cart:
    build: .
    command: node cart.js
    ports:
      - "8102:8080"

  payment:
    build: .
    command: node payment.js
    ports:
      - "8103:8080"

volumes:
  kafka-data:
```

The 3 services listen on the `8080` port into their container, so we open a
different port for each on our machine. Now you can launch your shop !

```shell
docker compose up -d --build
```

#### Aggregate the logs

Our services write into Kafka, now let's write the consumer that reads all of
them in one place. Same README of the client, the "Consumer" part:

>```js
>import { Consumer, stringDeserializers } from '@platformatic/kafka'
>
>// Create a consumer with string deserialisers
>const consumer = new Consumer({
>  groupId: 'my-consumer-group',
>  clientId: 'my-consumer',
>  bootstrapBrokers: ['localhost:9092'],
>  deserializers: stringDeserializers
>})
>
>// Create a consumer stream
>const stream = await consumer.consume({
>  autocommit: true,
>  topics: ['my-topic'],
>  sessionTimeout: 10000,
>  heartbeatInterval: 500
>})
>
>// Option 2: Async iterator consumption
>for await (const message of stream) {
>  console.log(`Received: ${message.key} -> ${message.value}`)
>  // Process message...
>}
>```
>
>https://github.com/platformatic/kafka#consumer

The new thing is the `groupId`, a consumer is always into a consumer group, and
Kafka remembers for each group the offset where it stopped into each
partition. This is what the `autocommit` does: it saves this offset
regularly. But by default this client starts at the latest message, so let's
find into its [consumer documentation](https://github.com/platformatic/kafka/blob/main/docs/consumer.md)
where to start:

>`EARLIEST`: Consume messages from the earliest available on the broker.
>
>`COMMITTED`: Resume the consumer group from the offset after the last
>committed offset.
>
>https://github.com/platformatic/kafka/blob/main/docs/consumer.md

At the top of the project let's create a `log-aggregator.js` file:

```js
// log-aggregator.js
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
```

We've defined here a consumer into the `log-aggregator` group (or the one
given into the `GROUP` environment variable, we will use it later), that starts
where its group stopped (`mode: 'committed'`), and from the first message when
the group has no offset yet (`fallbackMode: 'earliest'`). It runs on our
machine, not into a container, so its address is `localhost:9092`.

The `process.on('SIGINT', ...)` part runs when you stop it with `CTRL+C`, it
tells Kafka that we leave the group, otherwise Kafka waits for a minute before
giving our partitions to the next consumer of the group.

Then for each message, we read the JSON back and print it on one line, with
its partition and its offset.

>[!WARNING]
>This client needs Node.JS `22.22` or more (check with `node --version`).

The aggregator keeps running and printing, so launch it into a new terminal
(let's call it the second one, the first one is where you started the shop):

```shell
node log-aggregator.js
```

It waits, our new topic is empty. Now from the first terminal let's buy a
keyboard and a mouse:

```shell
curl -X POST http://localhost:8102/cart -H "Content-Type: application/json" -d '{"id": 1}'
curl -X POST http://localhost:8102/cart -H "Content-Type: application/json" -d '{"id": 2}'
curl -X POST http://localhost:8102/cart/checkout
```

And a screen, over the limit of our fake bank (a successful checkout prints
`OK`, this one is refused):

```shell
curl -X POST http://localhost:8102/cart -H "Content-Type: application/json" -d '{"id": 3}'
curl -X POST http://localhost:8102/cart/checkout
```

```txt
[{"id":3,"name":"screen","price":150}]Payment Required
```

Look at the second terminal:

```txt
[partition 0 offset 0] 2026-12-11T10:30:11.413Z info cart - keyboard added to the cart
[partition 0 offset 1] 2026-12-11T10:30:11.435Z info cart - mouse added to the cart
[partition 0 offset 2] 2026-12-11T10:30:11.460Z info cart - checkout of 45€ done
[partition 0 offset 3] 2026-12-11T10:30:11.469Z info cart - screen added to the cart
[partition 0 offset 4] 2026-12-11T10:30:11.478Z error cart - checkout of 150€ failed
[partition 1 offset 0] 2026-12-11T10:30:11.390Z info items - item keyboard asked
[partition 1 offset 1] 2026-12-11T10:30:11.432Z info items - item mouse asked
[partition 1 offset 2] 2026-12-11T10:30:11.467Z info items - item screen asked
[partition 2 offset 0] 2026-12-11T10:30:11.448Z info payment - payment of 45€ accepted
[partition 2 offset 1] 2026-12-11T10:30:11.476Z error payment - payment of 150€ refused, the card limit is 100€
```

The logs of our 3 services, in one place, and they keep coming as you call the
shop. Live, the lines are printed in the order they arrive, so your partitions
can be mixed, only a group that reads from the beginning goes partition by
partition (we will do it just after).

Let's decrypt it:

- `partition 0`, the partition where the message went. Kafka chooses it from
  the key, and our key is the name of the service, so all the `cart` logs are
  into the partition `0`, the `items` ones into the `1` and the `payment` ones
  into the `2`.
- `offset 0`, the position of the message into its partition, `0` is the first
  one, `1` the second one... Each partition counts its own offsets.

Keep in mind that the order is guaranteed only inside a partition, that's why
we put the same key on the messages that must stay in order.

#### Read the logs again

Stop your aggregator with `CTRL+C` and launch it again:

```shell
node log-aggregator.js
```

Nothing, our logs are not printed twice: the `log-aggregator` group already
read them, Kafka remembers its offsets.

Now the benefit of Kafka. A second team wants all the logs of the shop for its
own use, from the beginning. With a classic queue it's too late, a message read
is a message deleted. With Kafka, a new group starts from its own offsets, and
our aggregator takes the name of its group from the `GROUP` environment
variable.

So just launch it with a new group, it reads every log since the beginning,
even the ones that the `log-aggregator` group already read !

```shell
GROUP=replay node log-aggregator.js
```

```txt
[partition 0 offset 0] 2026-12-11T10:30:11.413Z info cart - keyboard added to the cart
[partition 0 offset 1] 2026-12-11T10:30:11.435Z info cart - mouse added to the cart
[partition 0 offset 2] 2026-12-11T10:30:11.460Z info cart - checkout of 45€ done
[partition 0 offset 3] 2026-12-11T10:30:11.469Z info cart - screen added to the cart
[partition 0 offset 4] 2026-12-11T10:30:11.478Z error cart - checkout of 150€ failed
[partition 1 offset 0] 2026-12-11T10:30:11.390Z info items - item keyboard asked
[partition 1 offset 1] 2026-12-11T10:30:11.432Z info items - item mouse asked
[partition 1 offset 2] 2026-12-11T10:30:11.467Z info items - item screen asked
[partition 2 offset 0] 2026-12-11T10:30:11.448Z info payment - payment of 45€ accepted
[partition 2 offset 1] 2026-12-11T10:30:11.476Z error payment - payment of 150€ refused, the card limit is 100€
```

So how long does Kafka keep them ? The default configuration of the broker is
into the container:

```shell
docker compose exec kafka grep retention.hours= /opt/kafka/config/broker.properties
```

```txt
log.retention.hours=168
```

`168` hours, so 7 days, then the old messages are deleted, read or not. It's
named the retention, and it can be changed for each topic.

And you can stop all of it, with its messages:

```shell
docker compose down -v
```
