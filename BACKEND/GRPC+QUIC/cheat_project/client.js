// client.js
import * as grpc from '@grpc/grpc-js'
import * as protoLoader from '@grpc/proto-loader'

const definition = protoLoader.loadSync('users.proto')
const { users } = grpc.loadPackageDefinition(definition)

const client = new users.UserService(
    process.env.GRPC_TARGET || 'localhost:50051',
    grpc.credentials.createInsecure()
)

client.getUser({ id: 1 }, (error, user) => {
    if (error) {
        console.error('error:', error.message)
        process.exit(1)
    }
    console.log(user)
    client.close()
})
