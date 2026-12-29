# Cheat sheet for MongoDB

## MongoDB

### Preamble

[MongoDB](https://www.mongodb.com/) is a document database: the data is stored
as documents that look like JSON, and two documents don't need to have the same
fields. It's part of what we call NoSQL ("not only SQL"), all the databases that
don't store the data into linked tables like a SQL one.

So why does it exist when we have SQL ? Into a SQL database the data is split
into tables, and all the rows of a table have the same columns. It's perfect
when everything looks the same, tho take the products of a shop: a keyboard has
a layout, a t-shirt has sizes and a fabric, a book has pages. You end with a lot
of empty columns or a lot of small tables, and showing one product means gluing
its pieces back together (a `JOIN`). With MongoDB a product is one document,
with its own fields, written and read in one piece. And because each document is
complete by itself, it's easier to spread them on several servers when there is
too much data for one.

It has a price: by default the database checks almost nothing (a price can be a
text, an order can belong to nobody), and a question that crosses several kinds
of data is harder to write. So it doesn't replace SQL, and if you hesitate
between both, take SQL.

In this workshop we will launch a MongoDB and a PostgreSQL side by side, put the
same shop into both, look at a case where MongoDB is simpler and at another one
where SQL protects us, see how to choose, then use MongoDB from `Node.JS`.

### Workshop

Let's look into the [Docker Hub page of MongoDB](https://hub.docker.com/_/mongo)
and let's find how to launch it, if you go down to the "via `docker compose`"
part you can see:

```yaml
services:
  mongo:
    image: mongo
    restart: always
    environment:
      MONGO_INITDB_ROOT_USERNAME: root
      MONGO_INITDB_ROOT_PASSWORD: example

  mongo-express:
    image: mongo-express
    restart: always
    ports:
      - 8081:8081
    environment:
      ME_CONFIG_MONGODB_URL: mongodb://root:example@mongo:27017/
      ME_CONFIG_BASICAUTH_ENABLED: true
      ME_CONFIG_BASICAUTH_USERNAME: mongoexpressuser
      ME_CONFIG_BASICAUTH_PASSWORD: mongoexpresspass
```

Way too much, let's remove the un-used parts. The `mongo-express` service is a
web interface, we don't need it, and we don't need the `restart` either.

Then let's put our own user and password, open the port of MongoDB, and add a
PostgreSQL next to it to compare them, into a `compose.yml` file:

```yaml
services:
  mongo:
    image: mongo:9
    ports:
      - "127.0.0.1:27017:27017"
    environment:
      MONGO_INITDB_ROOT_USERNAME: etna-admin
      MONGO_INITDB_ROOT_PASSWORD: etna-password

  postgres:
    image: postgres:18
    environment:
      POSTGRES_USER: etna-admin
      POSTGRES_PASSWORD: etna-password
      POSTGRES_DB: workshop
```

- `27017`, the default port of MongoDB, our `Node.JS` will need it. With
  `127.0.0.1` only our machine can open it, not the whole network.
- `postgres` has no port, we will only talk to it from its container.

Now you can launch both of them !

```shell
docker compose up -d
```

#### Play with the documents

MongoDB comes with its own shell, `mongosh`, it's already into the container
so let's open it with our user:

```shell
docker compose exec mongo mongosh -u etna-admin -p etna-password
```

>[!NOTE]
>If you have an `Authentication failed` or a `connect ECONNREFUSED`, MongoDB is
>still starting, wait a few seconds and try again.

You will have a lot of text and warnings but keep your calm, the only
important thing is the last line, the prompt, which tells into which database
you are:

```txt
test>
```

>[!NOTE]
>The words are not the same as in SQL, here is a quick showdown of what you
>have to remember:
>
> - a `table` -> a `collection`
> - a `row` -> a `document`
> - a `column` -> a `field`

Let's create the products of our shop:

```txt
test> use workshop
switched to db workshop
workshop> db.products.insertOne({ name: 'keyboard', price: 50, layout: 'azerty' })
{
  acknowledged: true,
  insertedId: ObjectId('6b3324aa604477e14231dd09')
}
workshop> db.products.insertOne({ name: 't-shirt', price: 20, sizes: ['S', 'M', 'L'], fabric: { cotton: 80, polyester: 20 } })
{
  acknowledged: true,
  insertedId: ObjectId('6b3324aa604477e14231dd0a')
}
workshop> db.products.insertOne({ name: 'book', price: 15, pages: 320 })
{
  acknowledged: true,
  insertedId: ObjectId('6b3324aa604477e14231dd0b')
}
```

The interesting part is everything that we didn't do: no `CREATE DATABASE`, no
`CREATE TABLE`, the `workshop` database and the `products` collection are
created when the first document arrives. And each product has its own fields,
even a list (`sizes`) or a document into the document (`fabric`).

Now let's read them:

```txt
workshop> db.products.find()
[
  {
    _id: ObjectId('6b3324aa604477e14231dd09'),
    name: 'keyboard',
    price: 50,
    layout: 'azerty'
  },
  {
    _id: ObjectId('6b3324aa604477e14231dd0a'),
    name: 't-shirt',
    price: 20,
    sizes: [ 'S', 'M', 'L' ],
    fabric: { cotton: 80, polyester: 20 }
  },
  {
    _id: ObjectId('6b3324aa604477e14231dd0b'),
    name: 'book',
    price: 15,
    pages: 320
  }
]
workshop> db.products.find({ sizes: 'M' })
[
  {
    _id: ObjectId('6b3324aa604477e14231dd0a'),
    name: 't-shirt',
    price: 20,
    sizes: [ 'S', 'M', 'L' ],
    fabric: { cotton: 80, polyester: 20 }
  }
]
workshop> db.products.find({ 'fabric.cotton': { $gt: 50 } }, { name: 1 })
[ { _id: ObjectId('6b3324aa604477e14231dd0a'), name: 't-shirt' } ]
```

- `db.products.find()`, all the documents of the collection (= `SELECT * FROM
  products`).
- `db.products.find({ sizes: 'M' })`, only the ones that have an `M` into their
  list, the filter is a document too.
- `{ 'fabric.cotton': { $gt: 50 } }`, we can search into the document of the
  document, here more than 50% of cotton, and `{ name: 1 }` keeps only the name.
- `_id`, we never wrote it, MongoDB adds this unique id on every document.

And to finish the update and the delete, the first document is always the
filter:

```txt
workshop> db.products.updateOne({ name: 'book' }, { $set: { price: 12 } })
{
  acknowledged: true,
  insertedId: null,
  matchedCount: 1,
  modifiedCount: 1,
  upsertedCount: 0
}
workshop> db.products.deleteOne({ name: 'book' })
{ acknowledged: true, deletedCount: 1 }
```

You can leave the shell with `exit`.

>[!NOTE]
>We will not overexplain every operator (`$gt`, `$set`...), you can find
>whatever you want here: https://www.mongodb.com/docs/manual/crud/

#### The same products into SQL

Let's put our keyboard and our t-shirt into PostgreSQL to compare, open its
shell:

```shell
docker compose exec postgres psql -U etna-admin workshop
```

A column holds one simple value, so the fabric becomes 2 columns, and the list
of sizes needs its own table:

```sql
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    price INT NOT NULL,
    layout TEXT,
    cotton INT,
    polyester INT
);

CREATE TABLE sizes (
    product_id INT NOT NULL REFERENCES products(id),
    size TEXT NOT NULL
);

INSERT INTO products (name, price, layout) VALUES ('keyboard', 50, 'azerty');
INSERT INTO products (name, price, cotton, polyester) VALUES ('t-shirt', 20, 80, 20);
INSERT INTO sizes VALUES (2, 'S'), (2, 'M'), (2, 'L');
```

And let's read the products (if the result takes the whole screen, `q` to leave
it):

```sql
SELECT * FROM products;
```

```txt
 id |   name   | price | layout | cotton | polyester 
----+----------+-------+--------+--------+-----------
  1 | keyboard |    50 | azerty |        |          
  2 | t-shirt  |    20 |        |     80 |        20
(2 rows)
```

Then the whole t-shirt, with its sizes:

```sql
SELECT * FROM products JOIN sizes ON sizes.product_id = products.id WHERE name = 't-shirt';
```

```txt
 id |  name   | price | layout | cotton | polyester | product_id | size 
----+---------+-------+--------+--------+-----------+------------+------
  2 | t-shirt |    20 |        |     80 |        20 |          2 | S
  2 | t-shirt |    20 |        |     80 |        20 |          2 | M
  2 | t-shirt |    20 |        |     80 |        20 |          2 | L
(3 rows)
```

It works, tho look at the holes: every new kind of product adds columns that are
empty for all the others, and one t-shirt comes back in 3 rows that our code has
to put back together. With 200 kinds of products it's not possible to follow,
and with MongoDB there is nothing to do.

>[!NOTE]
>PostgreSQL can also store JSON into a column, with the `jsonb` type. So if only
>one small part of your data is like this, you don't need a second database.

#### Where SQL protects us

So why not use MongoDB for everything ? Let's add the customers of our shop and
their orders, first into PostgreSQL (still into `psql`):

```sql
CREATE TABLE customers (
    id INT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL
);

CREATE TABLE orders (
    customer_id INT NOT NULL REFERENCES customers(id),
    total INT NOT NULL
);

INSERT INTO customers VALUES (1, 'jean', 'Paris'), (2, 'marc', 'Lyon'), (3, 'luc', 'Paris');
INSERT INTO orders VALUES (1, 50), (1, 20), (2, 35), (3, 15);
```

The boss wants to know how much each city spent:

```sql
SELECT city, SUM(total) FROM orders JOIN customers ON customers.id = orders.customer_id GROUP BY city;
```

```txt
 city  | sum 
-------+-----
 Lyon  |  35
 Paris |  85
(2 rows)
```

Now let's do two mistakes, an order with a price in letters, and `jean` who
deletes his account:

```sql
INSERT INTO orders VALUES (2, 'fifty');
DELETE FROM customers WHERE name = 'jean';
```

```txt
ERROR:  invalid input syntax for type integer: "fifty"
LINE 1: INSERT INTO orders VALUES (2, 'fifty');
                                      ^
ERROR:  update or delete on table "customers" violates foreign key constraint "orders_customer_id_fkey" on table "orders"
DETAIL:  Key (id)=(1) is still referenced from table "orders".
```

Both are refused: `total` is an `INT`, and with `REFERENCES customers(id)` the
database knows that `jean` still has orders. Leave `psql` with `\q`, open
`mongosh` again and let's do exactly the same:

```shell
docker compose exec mongo mongosh -u etna-admin -p etna-password
```

```txt
test> use workshop
switched to db workshop
workshop> db.customers.insertMany([{ _id: 1, name: 'jean', city: 'Paris' }, { _id: 2, name: 'marc', city: 'Lyon' }, { _id: 3, name: 'luc', city: 'Paris' }])
{ acknowledged: true, insertedIds: { '0': 1, '1': 2, '2': 3 } }
workshop> db.orders.insertMany([{ customer: 1, total: 50 }, { customer: 1, total: 20 }, { customer: 2, total: 35 }, { customer: 3, total: 15 }])
{
  acknowledged: true,
  insertedIds: {
    '0': ObjectId('6b3324aae34e8bcfc811c4c2'),
    '1': ObjectId('6b3324aae34e8bcfc811c4c3'),
    '2': ObjectId('6b3324aae34e8bcfc811c4c4'),
    '3': ObjectId('6b3324aae34e8bcfc811c4c5')
  }
}
```

And the question of the boss, you can paste it in one go:

```js
db.orders.aggregate([
    { $lookup: { from: 'customers', localField: 'customer', foreignField: '_id', as: 'customer' } },
    { $unwind: '$customer' },
    { $group: { _id: '$customer.city', sum: { $sum: '$total' } } },
])
```

```txt
[ { _id: 'Lyon', sum: 35 }, { _id: 'Paris', sum: 85 } ]
```

Same answer (the order of the cities can change), so MongoDB can cross two
collections too (`$lookup` is its `JOIN`), it's only longer to write. Now our
two mistakes:

```txt
workshop> db.orders.insertOne({ customer: 2, total: 'fifty' })
{
  acknowledged: true,
  insertedId: ObjectId('6b3324abe34e8bcfc811c4c6')
}
workshop> db.customers.deleteOne({ name: 'jean' })
{ acknowledged: true, deletedCount: 1 }
```

Both are accepted. Paste the question of the boss again:

```txt
[ { _id: 'Paris', sum: 15 }, { _id: 'Lyon', sum: 35 } ]
```

This step is super important: Paris went from `85` to `15`, and the order of
`fifty` is counted nowhere. The orders of `jean` are still here, they just
belong to nobody, and there is no error to tell it. With MongoDB it's your code
that has to think about all of this.

>[!NOTE]
>MongoDB can check the documents too, if you ask for it, here the type of
>`total` for the next ones:
>
>```js
>db.runCommand({ collMod: 'orders', validator: { $jsonSchema: { required: ['customer', 'total'], properties: { total: { bsonType: 'int' } } } } })
>```
>
>The order of `fifty` is now refused with `Document failed validation`. Tho it
>can't check that the customer exists, there is no `REFERENCES`.

>[!TIP]
>Why not put the orders into the document of the customer, like the sizes of the
>t-shirt ? Because a t-shirt has a few sizes, but a customer can have orders
>without end, and a document is limited to 16MB. Put together what is small and
>always read together.

#### So, MongoDB or SQL ?

With this in mind, ask yourself what your data looks like. Take MongoDB when:

- you read and write the object as one block: the page of a product, an article
  with its paragraphs, the save of a game, the settings of a user.
- the objects don't have the same fields, or you don't decide them: a catalog,
  the answers of other APIs, a form that the users build themselves.
- there is really too much data for one server and you always search it by the
  same key: the measures of a sensor, the messages of a conversation. MongoDB
  knows how to spread a collection on several servers, it's called the sharding.

Take SQL when:

- your data is linked: the customers, their orders, the invoices, the stock.
- a mistake costs money: a payment, the booking of a seat. The rules are into
  the database, so no code can forget them.
- you will have questions that you don't know yet: statistics, reports, "how
  much per city and per month".

Most applications (yours too, probably) are in the second list, that's why SQL
is the good default choice. And you can use both: a real shop can keep its
orders into PostgreSQL and its catalog into MongoDB.

>[!WARNING]
>Two bad reasons to take MongoDB: "SQL is slow", a PostgreSQL with the good
>indexes answers fast with millions of rows, and "I don't have to think about my
>tables", the structure is still here, it's only into your code instead of the
>database.

#### Connect Node.JS

Let's keep MongoDB for what it does well, the catalog, and put an API in front
of it. Into the
[MongoDB documentation for Node.JS](https://www.mongodb.com/docs/drivers/node/current/),
the official package is named `mongodb`, let's create the project and install
it with [Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm i express mongodb
```

At the top of the project let's create a `db.js` file:

```js
// db.js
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
```

The url follows this pattern: `mongodb://user:password@host:port`, with the
values of our `compose.yml`. Then we take the `workshop` database and its
`products` collection, same as the `use workshop` and `db.products` that we
typed into the shell. And if the collection is empty (after a `down -v` for
example), the script puts our products back, so we never have to fill the
database by hand.

>[!WARNING]
>The password is into the code here, **ONLY IN LOCAL STATE**, a real one comes
>from the environment and is never committed.

And a `server.js` with two routes, one to read the products and one to add a
new one:

```js
// server.js
import express from 'express'

import { products } from './db.js'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.get('/products', async (req, res) => {
    res.json(await products.find().toArray())
})

app.post('/products', async (req, res) => {
    if (typeof req.body?.name !== 'string' || typeof req.body.price !== 'number')
        return res.sendStatus(400)

    await products.insertOne(req.body)

    return res.sendStatus(201)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

- `products.find().toArray()`, the same `find` as into the shell, `toArray`
  gives the documents as a list.
- the `if`, the database will not check the product, so we do it: a `name` and a
  `price` are mandatory, everything else is free.

```shell
node server.js
```

From another terminal, let's read our catalog:

```shell
curl http://localhost:8080/products
```

```txt
[{"_id":"6b3324aa604477e14231dd09","name":"keyboard","price":50,"layout":"azerty"},{"_id":"6b3324aa604477e14231dd0a","name":"t-shirt","price":20,"sizes":["S","M","L"],"fabric":{"cotton":80,"polyester":20}}]
```

Then a product without a price:

```shell
curl -X POST http://localhost:8080/products -H "Content-Type: application/json" -d '{"name": "lamp"}'
```

```txt
Bad Request
```

And now the shop sells plants, a kind of product that nobody planned. No table
to change, no code to modify, just send it !

```shell
curl -X POST http://localhost:8080/products -H "Content-Type: application/json" -d '{"name": "cactus", "price": 8, "height": 12, "watering": {"every": 30, "unit": "days"}}'
curl http://localhost:8080/products
```

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
