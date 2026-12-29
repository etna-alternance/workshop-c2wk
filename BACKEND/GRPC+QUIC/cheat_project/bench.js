// bench.js
import * as grpc from '@grpc/grpc-js'
import * as protoLoader from '@grpc/proto-loader'
import { makeUser, makeUsers } from './users.js'

const calls = Number(process.env.CALLS) || 2000
const rest = process.env.REST_URL || 'http://localhost:8070'

const definition = protoLoader.loadSync('users.proto')
const { users } = grpc.loadPackageDefinition(definition)
const service = users.UserService.service
const client = new users.UserService(
    process.env.GRPC_TARGET || 'localhost:50051',
    grpc.credentials.createInsecure()
)

// size of the same answer, as JSON and as protobuf
const jsonSize = (object) => Buffer.byteLength(JSON.stringify(object))
const protoSize = (object) => service.GetUser.responseSerialize(object).length

const one = makeUser(1)
const list = { users: makeUsers(100) }
console.log('one user    JSON', jsonSize(one), 'bytes, protobuf', protoSize(one), 'bytes')
console.log('100 users   JSON', jsonSize(list), 'bytes, protobuf', service.ListUsers.responseSerialize(list).length, 'bytes')

// one call after the other, like a client that needs each answer to go on
async function timeIt(name, call) {
    const start = performance.now()
    for (let i = 0; i < calls; i++) await call(i + 1)
    const ms = performance.now() - start
    console.log(name.padEnd(10), calls, 'calls in', Math.round(ms), 'ms,', (ms / calls).toFixed(2), 'ms per call')
}

const grpcGet = (id) => new Promise((resolve, reject) => {
    client.getUser({ id }, (error, user) => error ? reject(error) : resolve(user))
})
const restGet = async (id) => (await fetch(`${rest}/users/${id}`)).json()

// warm up, so the first connection is not counted
await grpcGet(1)
await restGet(1)

await timeIt('REST', restGet)
await timeIt('gRPC', grpcGet)
client.close()
