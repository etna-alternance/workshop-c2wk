import { MongoClient } from 'mongodb'

const MONGO_URL = process.env.MONGO_URL || 'mongodb://etna-admin:etna-password@localhost:27017'

const client = new MongoClient(MONGO_URL)

export const products = client.db('workshop').collection('products')

if (await products.countDocuments() === 0) {
    await products.insertMany([
        { name: 'keyboard', price: 50, layout: 'azerty' },
        { name: 't-shirt', price: 20, sizes: ['S', 'M', 'L'], fabric: { cotton: 80, polyester: 20 } },
    ])
}
