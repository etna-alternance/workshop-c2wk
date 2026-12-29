// server.js
import express from 'express'
import * as grpc from '@grpc/grpc-js'
import * as protoLoader from '@grpc/proto-loader'
import { makeUser, makeUsers } from './users.js'

// REST / JSON over HTTP/1.1
const app = express()
const port = process.env.PORT || 8070

app.get('/users/:id', (req, res) => {
    res.json(makeUser(Number(req.params.id)))
})

app.get('/users', (req, res) => {
    res.json({ users: makeUsers(Number(req.query.count) || 10) })
})

app.listen(port, () => {
    console.log('REST server started on port', port)
})

// gRPC / protobuf over HTTP/2
const definition = protoLoader.loadSync('users.proto')
const { users } = grpc.loadPackageDefinition(definition)
const grpcPort = process.env.GRPC_PORT || 50051

const grpcServer = new grpc.Server()

grpcServer.addService(users.UserService.service, {
    getUser: (call, callback) => {
        callback(null, makeUser(call.request.id))
    },
    listUsers: (call, callback) => {
        callback(null, { users: makeUsers(call.request.count || 10) })
    }
})

grpcServer.bindAsync(`0.0.0.0:${grpcPort}`, grpc.ServerCredentials.createInsecure(), () => {
    console.log('gRPC server started on port', grpcPort)
})
