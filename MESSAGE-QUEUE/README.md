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

In this workshop we will launch a Kafka with Docker, send and read messages by
hand with the tools that come with it, then create a fake shop of 3
micro-services in `Node.JS` (`items`, `cart` and `payment`) that send all their
logs into a `logs` topic, and one `log-aggregator` that reads them all in one
place.

### Workshop

Let's look into the [Docker Hub page of Kafka](https://hub.docker.com/r/apache/kafka)
and let's find the command, if you look to the "Quick start" part you can see:

```shell
docker run -d --name broker apache/kafka:latest
```

It works, tho we don't want to remember this command and the port is not
reachable from our machine, so let's write the same thing into a `compose.yml`
file:

```yaml
services:
  kafka:
    image: apache/kafka:4.4.0
    ports:
      - "9092:9092"
```

We've defined here a `kafka` service, using the version `4.4.0` of the image,
and we open the `9092` port which is the default one of Kafka. Now you can
launch your Kafka !

```shell
docker compose up -d
```

>[!NOTE]
>Kafka used to need a second tool, ZooKeeper, to run. Since the version `4`
>it's gone, Kafka manages itself (this mode is named KRaft), and this image runs
>everything into one container.

#### Create a topic by hand

Kafka comes with its own tools, they are already into the container, so let's
open a shell into the folder where they are:

```shell
docker compose exec --workdir /opt/kafka/bin kafka sh
```

Everything we send to Kafka goes into a topic, let's read what the
[Kafka introduction](https://kafka.apache.org/intro) says about it:

>Events are organized and durably stored in topics. Very simplified, a topic is
>similar to a folder in a filesystem, and the events are the files in that
>folder. An example topic name could be “payments”.
>
>https://kafka.apache.org/intro

So let's create our `logs` topic:

```shell
./kafka-topics.sh --bootstrap-server localhost:9092 --create --topic logs --partitions 3
```

`--bootstrap-server` is the address of the Kafka to talk to, here we are into
its container so it's `localhost`. Then `--partitions 3` cuts our topic into 3
parts, named partitions, each message goes into only one of them. With several
partitions, several Kafka servers and several readers can share the work, we
only have one server but we will see the readers later.

You can check what Kafka created:

```shell
./kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic logs
```

```txt
Topic: logs	TopicId: zTe9W8yqTcesdnVyKQ5X7A	PartitionCount: 3	ReplicationFactor: 1	Configs: min.insync.replicas=1,segment.bytes=1073741824
	Topic: logs	Partition: 0	Leader: 1	Replicas: 1	Isr: 1	Elr: 	LastKnownElr: 
	Topic: logs	Partition: 1	Leader: 1	Replicas: 1	Isr: 1	Elr: 	LastKnownElr: 
	Topic: logs	Partition: 2	Leader: 1	Replicas: 1	Isr: 1	Elr: 	LastKnownElr: 
```

Our 3 partitions, `0`, `1` and `2`, all on the Kafka number `1` (the only one).

#### Send and read messages by hand

The one who writes into a topic is a producer, the one who reads is a consumer.
Open a second terminal, open the same shell into the container and launch a
consumer on our topic:

```shell
docker compose exec --workdir /opt/kafka/bin kafka sh
```

```shell
./kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic logs --formatter-property print.partition=true --formatter-property print.offset=true --formatter-property print.key=true
```

It waits for messages, the `--formatter-property` options only ask it to print
more than the message itself, we will see why just after.

Now go back to your first terminal and launch a producer:

```shell
./kafka-console-producer.sh --bootstrap-server localhost:9092 --topic logs --reader-property parse.key=true --reader-property key.separator=:
```

It waits for you at a `>` prompt, each line that you write is a message. With
the `--reader-property` options, what is before the `:` is the key of the
message, let's say that the key is the name of the service that sends it.
Write those 3 lines, one by one:

```txt
>cart:keyboard added
>payment:payment accepted
>cart:cart emptied
```

And look at your second terminal:

```txt
The consumer rebalance protocol (KIP-848) is production-ready! Set group.protocol=consumer to try it out. See https://kafka.apache.org/documentation/#consumer_rebalance_protocol
Partition:0	Offset:0	cart	keyboard added
Partition:2	Offset:0	payment	payment accepted
Partition:0	Offset:1	cart	cart emptied
```

Don't mind the first line, it's only an information about something we don't
use. Let's decrypt the others:

- `Partition:0`, the partition where the message went. Kafka chooses it from
  the key, so all the `cart` messages are into the partition `0`, and the
  `payment` one into the `2`.
- `Offset:0`, the position of the message into its partition, `0` is the
  first one, `1` the second one... Each partition counts its own offsets.
- `cart`, the key, then the message itself.

Now stop the consumer with `CTRL+C` and launch it again with `--from-beginning`
at the end:

```shell
./kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic logs --formatter-property print.partition=true --formatter-property print.offset=true --formatter-property print.key=true --from-beginning
```

```txt
The consumer rebalance protocol (KIP-848) is production-ready! Set group.protocol=consumer to try it out. See https://kafka.apache.org/documentation/#consumer_rebalance_protocol
Partition:0	Offset:0	cart	keyboard added
Partition:0	Offset:1	cart	cart emptied
Partition:2	Offset:0	payment	payment accepted
```

The interesting part is that our messages are still here, they were already
read, and Kafka gives them back. Also look at the order: it's not the order in
which we wrote them, Kafka reads partition by partition. Keep in mind that the
order is guaranteed only inside a partition, that's why we put the same key on
the messages that must stay in order.

So how long does Kafka keep them ? The default configuration is into the
container:

```shell
grep retention.hours= /opt/kafka/config/server.properties
```

```txt
log.retention.hours=168
```

`168` hours, so 7 days, then the old messages are deleted, read or not. It's
named the retention, and it can be changed for each topic.

You can stop the consumer and the producer with `CTRL+C`, and leave the shells
with `exit`.

#### Define the shop

Initialize the Node.JS project creating the `package.json` and install
[Express](https://expressjs.com/) and a Kafka client:

```shell
npm init -y
npm pkg set type=module
npm i -E express@5.3.0 @platformatic/kafka@2.20.0
```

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

The same as our console producer: an address, a topic, a key and a value.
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
name of the service as key, so each service keeps its order like we saw.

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

#### Define the listeners

Before launching the shop, our Kafka needs one change. A Kafka client doesn't
only talk to the address that we give it: it first asks this address the list
of the Kafka servers, then it connects itself to them with the addresses that
Kafka gives back. Let's see which address our Kafka gives:

```shell
docker compose exec kafka grep listeners= /opt/kafka/config/server.properties
```

```txt
listeners=PLAINTEXT://:9092,CONTROLLER://:9093
advertised.listeners=PLAINTEXT://localhost:9092
```

`listeners` is where Kafka listens, `advertised.listeners` is the address that
it gives to the clients, here `localhost:9092`. It's fine for the tools into
its own container, tho into the `cart` container `localhost` is the cart
itself, and nobody listens on its `9092` port.

>[!WARNING]
>If you keep this configuration and put `kafka:9092` into the `logger.js`, the
>shop answers very slowly, no log arrives into Kafka, and
>`docker compose logs cart` gives
>`NetworkError: Connection to localhost:9092 failed`.

So we need to change the configuration, let's go back to the Docker Hub page,
into the "Overriding the default broker configuration" part:

>It's important to note that if you are overriding *any* configuration, then
>*none* of the default configurations will be used.
>
>https://hub.docker.com/r/apache/kafka

And right after it gives us a `docker-compose.yml` with everything that we
have to write:

>```yaml
>services:
>  broker:
>    image: apache/kafka:latest
>    container_name: broker
>    environment:
>      KAFKA_NODE_ID: 1
>      KAFKA_PROCESS_ROLES: broker,controller
>      KAFKA_LISTENERS: PLAINTEXT://localhost:9092,CONTROLLER://localhost:9093
>      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://localhost:9092
>      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
>      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT
>      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@localhost:9093
>      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
>      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: 1
>      KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: 1
>      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: 0
>      KAFKA_NUM_PARTITIONS: 3
>```
>
>https://hub.docker.com/r/apache/kafka

Each environment variable is a line of the configuration file, `KAFKA_` and the
name in capitals with `_` in place of the `.`: `KAFKA_ADVERTISED_LISTENERS` is
`advertised.listeners`. We don't use transactions and we create our topics by
hand, so let's remove the `TRANSACTION` lines and `KAFKA_NUM_PARTITIONS`.

We will not overexplain every line, the node id, the roles (`broker` stores the
messages, `controller` manages the cluster, here the same container does both)
and the quorum are the basic ones of a Kafka alone. The two to know:
`KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1`, Kafka wants 3 copies of the
offsets of the consumers by default and we only have one server, and
`KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: 0`, a consumer starts to read without
waiting 3 seconds.

Now the listeners, our Kafka must give two different addresses: `kafka` to the
containers and `localhost` to our machine. Same page, into the "Multiple nodes"
part:

>Brokers have two listeners: one for communicating within the Docker network
>and one for connecting from the host machine.
>
>https://hub.docker.com/r/apache/kafka

With this in mind, here is our whole `compose.yml`, with our Kafka
configuration and the 3 services of the shop:

```yaml
services:
  kafka:
    image: apache/kafka:4.4.0
    ports:
      - "9092:9092"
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

So now, Kafka listens on 3 ports into its container:

- `PLAINTEXT` on `19092`, it gives `kafka:19092` to the clients, for our
  containers.
- `PLAINTEXT_HOST` on `9092`, it gives `localhost:9092` to the clients, for our
  machine (it's the port that we open), and for the tools into its container.
- `CONTROLLER` on `9093`, for Kafka itself.

`KAFKA_LISTENER_SECURITY_PROTOCOL_MAP` says that our two new names are pure
`PLAINTEXT` (no encryption), and `KAFKA_LOG_DIRS` is the folder where Kafka
writes the messages, we put a volume on it so they survive the container.

The 3 services listen on the `8080` port into their container, so we open a
different port for each on our machine. Now you can launch your shop !

```shell
docker compose up -d --build
```

The `kafka` container is created again with the new configuration, and the old
one is removed with our `logs` topic: it was written into the `/tmp` of the old
container. So let's create it again, now it goes into our volume:

```shell
docker compose exec --workdir /opt/kafka/bin kafka ./kafka-topics.sh --bootstrap-server localhost:9092 --create --topic logs --partitions 3
```

```txt
Created topic logs.
```

>[!NOTE]
>Kafka needs a few seconds to start, if you are fast, the command prints some
>`Connection to node -1 (localhost/127.0.0.1:9092) could not be established`
>warnings before the `Created topic logs.`, don't panic, it waits for Kafka.

>[!NOTE]
>[Redpanda](https://www.redpanda.com/) is another broker that speaks the same
>protocol as Kafka, our services and our aggregator work with it without
>changing a line. Only the `kafka` service of the `compose.yml` changes (here
>with the same two listeners), and its tool is `rpk` in place of the
>`kafka-*.sh` scripts:
>
>```yaml
>  kafka:
>    image: redpandadata/redpanda:v26.2.7
>    command:
>      - redpanda start
>      - --mode dev-container
>      - --smp 1
>      - --kafka-addr internal://0.0.0.0:19092,external://0.0.0.0:9092
>      - --advertise-kafka-addr internal://kafka:19092,external://localhost:9092
>    ports:
>      - "9092:9092"
>```
>
>```shell
>docker compose exec kafka rpk topic create logs -p 3
>```
>
>See more here: https://docs.redpanda.com/current/get-started/quick-start/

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

Launch it into your second terminal:

```shell
node log-aggregator.js
```

It waits, our new topic is empty. Now from your first terminal let's buy a
keyboard and a mouse:

```shell
curl -X POST http://localhost:8102/cart -H "Content-Type: application/json" -d '{"id": 1}'
curl -X POST http://localhost:8102/cart -H "Content-Type: application/json" -d '{"id": 2}'
curl -X POST http://localhost:8102/cart/checkout
```

And a screen, over the limit of our fake bank:

```shell
curl -X POST http://localhost:8102/cart -H "Content-Type: application/json" -d '{"id": 3}'
curl -X POST http://localhost:8102/cart/checkout
```

```txt
[{"id":3,"name":"screen","price":150}]Payment Required
```

Look at your second terminal:

```txt
[partition 1 offset 0] 2026-12-01T13:14:35.429Z info items - item keyboard asked
[partition 0 offset 0] 2026-12-01T13:14:35.465Z info cart - keyboard added to the cart
[partition 1 offset 1] 2026-12-01T13:14:35.504Z info items - item mouse asked
[partition 0 offset 1] 2026-12-01T13:14:35.507Z info cart - mouse added to the cart
[partition 2 offset 0] 2026-12-01T13:14:35.529Z info payment - payment of 45€ accepted
[partition 0 offset 2] 2026-12-01T13:14:35.552Z info cart - checkout of 45€ done
[partition 1 offset 2] 2026-12-01T13:14:35.581Z info items - item screen asked
[partition 0 offset 3] 2026-12-01T13:14:35.584Z info cart - screen added to the cart
[partition 2 offset 1] 2026-12-01T13:14:35.594Z error payment - payment of 150€ refused, the card limit is 100€
[partition 0 offset 4] 2026-12-01T13:14:35.597Z error cart - checkout of 150€ failed
```

The logs of our 3 services, in one place, and they keep coming as you call the
shop. Each service has its own key so its own partition (`items` into the `1`,
`cart` into the `0`, `payment` into the `2`), and each partition counts its
offsets.

>[!NOTE]
>What we did is named log aggregation, and it's only one of the uses of Kafka,
>let's look at the [official list](https://kafka.apache.org/uses): messaging,
>website activity tracking, metrics, log aggregation, stream processing, event
>sourcing and commit log.
>
>> Kafka works well as a replacement for a more traditional message broker.
>> Message brokers are used for a variety of reasons (to decouple processing
>> from data producers, to buffer unprocessed messages, etc).
>>
>> https://kafka.apache.org/uses
>
>Into our shop, it could be:
>
> - Messaging, the `cart` sends an `order-paid` message into an `orders` topic
>   after the payment, and a `delivery` service reads it to send the package,
>   even if it was down at this moment.
> - Website activity tracking, each page seen or item searched goes into a
>   `page-views` topic, to know what the clients look at.
> - Metrics, each service sends its numbers (requests, errors, time) into a
>   `metrics` topic, for a dashboard.
> - Stream processing, a service reads `page-views` and writes the top 10 of the
>   items into another topic, every minute.

#### Read the logs again

Stop your aggregator with `CTRL+C` and launch it again:

```shell
node log-aggregator.js
```

Nothing, our logs are not printed twice: the `log-aggregator` group already
read them, Kafka remembers its offsets. You can see them with the tool of the
container, into your first terminal:

```shell
docker compose exec --workdir /opt/kafka/bin kafka ./kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group log-aggregator
```

```txt
GROUP           TOPIC           PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG             CONSUMER-ID                                         HOST            CLIENT-ID
log-aggregator  logs            0          5               5               0               log-aggregator-4ab568fe-ec7e-4bc4-abc0-27824e1caf5b /172.24.0.1     log-aggregator
log-aggregator  logs            1          3               3               0               log-aggregator-4ab568fe-ec7e-4bc4-abc0-27824e1caf5b /172.24.0.1     log-aggregator
log-aggregator  logs            2          2               2               0               log-aggregator-4ab568fe-ec7e-4bc4-abc0-27824e1caf5b /172.24.0.1     log-aggregator
```

`CURRENT-OFFSET` is where the group is, `LOG-END-OFFSET` is where the partition
is, and `LAG` the difference, how many messages are waiting for this group.

Now open a third terminal and launch a second aggregator, into the same group:

```shell
node log-aggregator.js
```

Call the shop again from your first terminal:

```shell
curl -X POST http://localhost:8102/cart -H "Content-Type: application/json" -d '{"id": 2}'
curl -X POST http://localhost:8102/cart/checkout
```

The screen is still into the cart, so the payment is refused again, tho look
at your two terminals:

```txt
[partition 0 offset 5] 2026-12-01T13:15:04.626Z info cart - mouse added to the cart
[partition 2 offset 2] 2026-12-01T13:15:04.642Z error payment - payment of 165€ refused, the card limit is 100€
[partition 0 offset 6] 2026-12-01T13:15:04.647Z error cart - checkout of 165€ failed
```

```txt
[partition 1 offset 3] 2026-12-01T13:15:04.619Z info items - item mouse asked
```

Each line arrives only into one of them: the 3 partitions are shared between
the consumers of the group, one has 2 of them and the other one has 1. This
is how we read faster, more consumers into the same group, up to the number of
partitions. Stop both aggregators with `CTRL+C`.

So now, a second team wants all the logs of the shop for its own use, from the
beginning. With a classic queue it's too late, a message read is a message
deleted. With Kafka, a new group starts from its own offsets, and our
aggregator takes the name of its group from the `GROUP` environment variable.

And just launch it with a new group, it reads every log since the beginning,
even the ones that the `log-aggregator` group already read !

```shell
GROUP=replay node log-aggregator.js
```

```txt
[partition 0 offset 0] 2026-12-01T13:14:35.465Z info cart - keyboard added to the cart
[partition 0 offset 1] 2026-12-01T13:14:35.507Z info cart - mouse added to the cart
[partition 0 offset 2] 2026-12-01T13:14:35.552Z info cart - checkout of 45€ done
[partition 0 offset 3] 2026-12-01T13:14:35.584Z info cart - screen added to the cart
[partition 0 offset 4] 2026-12-01T13:14:35.597Z error cart - checkout of 150€ failed
[partition 0 offset 5] 2026-12-01T13:15:04.626Z info cart - mouse added to the cart
[partition 0 offset 6] 2026-12-01T13:15:04.647Z error cart - checkout of 165€ failed
[partition 1 offset 0] 2026-12-01T13:14:35.429Z info items - item keyboard asked
[partition 1 offset 1] 2026-12-01T13:14:35.504Z info items - item mouse asked
[partition 1 offset 2] 2026-12-01T13:14:35.581Z info items - item screen asked
[partition 1 offset 3] 2026-12-01T13:15:04.619Z info items - item mouse asked
[partition 2 offset 0] 2026-12-01T13:14:35.529Z info payment - payment of 45€ accepted
[partition 2 offset 1] 2026-12-01T13:14:35.594Z error payment - payment of 150€ refused, the card limit is 100€
[partition 2 offset 2] 2026-12-01T13:15:04.642Z error payment - payment of 165€ refused, the card limit is 100€
```
