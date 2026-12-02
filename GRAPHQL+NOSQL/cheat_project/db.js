import { MongoClient } from 'mongodb'

const MONGO_URL = process.env.MONGO_URL || 'mongodb://etna-admin:etna-password@localhost:27017'

export const client = new MongoClient(MONGO_URL)

export const users = client.db('workshop').collection('users')
