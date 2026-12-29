# Cheat sheet for API documentation

## OpenAPI

### Preamble

The OpenAPI Specification, previously known as the Swagger Specification, is a
specification for a machine-readable interface definition language for
describing, producing, consuming and visualizing web services.

Said more simply: it's one file that says which routes an API has, what each
one receives and what it answers. A human can read it, and a tool like
[Swagger UI](https://swagger.io/tools/swagger-ui/) can turn it into a web page
where you can try each route.

Without it, the people who use your API (the front developer, another team)
have to read your code, or ask you, or trust a wiki page that nobody updated.
With the file next to the code there is one place to look at, and tools can
read it too: the page where you try the routes, the generation of clients, the
tests. The price: it's one more file to write, and by default nothing checks
that it says the truth, so you have to keep it up to date.

In this workshop we will create a small `Node.JS` API with 3 routes, describe
it into an `openapi.yml` file starting from the official example, show it into
a web page with Swagger UI, and try our routes from this page.

### Workshop

Initialize the Node.JS project creating the `package.json` and install
[Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm i express
```

#### Define the API

We need something to document, so let's create a `server.js` file with a pet
store, we can list the pets, create one, and get one by its id:

```js
// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

const pets = [
    { id: 1, name: 'Rex', tag: 'dog' },
]

app.use(express.json())

app.get('/pets', (req, res) => {
    return res.status(200).json(pets)
})

app.post('/pets', (req, res) => {
    const name = req.body?.name
    const tag = req.body?.tag

    if (!name) {
        return res.sendStatus(400)
    }

    const pet = { id: pets.length + 1, name, tag }

    pets.push(pet)

    return res.status(201).json(pet)
})

app.get('/pets/:petId', (req, res) => {
    const pet = pets.find((pet) => pet.id === Number(req.params.petId))

    if (!pet) {
        return res.sendStatus(404)
    }

    return res.status(200).json(pet)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

```shell
node server.js
```

#### Use it without documentation

Now forget that you wrote this code. You are the front developer of the team,
someone told you "the API is on the port 8080, you can create a pet with
`/pets`", so into another terminal you try:

```shell
curl -X POST http://localhost:8080/pets -d 'name=Felix'
```

```txt
Bad Request
```

And that's all we know. Is the field called `name` ? Is it the format ? Is
there another mandatory field ? The only way to know is to open the
`server.js` and read it, and this is exactly the problem: nobody should have
to read your code to use your API.

#### Describe the API

Let's scrap the doc, the OpenAPI Initiative keeps examples of this file into
its [learn.openapis.org](https://learn.openapis.org/) repository, and it's a
pet store too (the pet store is the "hello world" of the API documentation).
Stop the server and take it:

```shell
curl -o openapi.yml https://raw.githubusercontent.com/OAI/learn.openapis.org/main/examples/v3.0/petstore.yaml
```

You will have a pretty file with a lot of text but keep your calm and let's
decrypt this long file !

```yaml
openapi: 3.0.0
info:
  version: 1.0.0
  title: Swagger Petstore
  license:
    name: MIT
servers:
  - url: http://petstore.swagger.io/v1
paths:
  /pets:
    get:
      summary: List all pets
      operationId: listPets
      tags:
        - pets
      parameters:
        - name: limit
          in: query
          description: How many items to return at one time (max 100)
          required: false
          schema:
            type: integer
            maximum: 100
            format: int32
      responses:
        '200':
          description: A paged array of pets
          headers:
            x-next:
              description: A link to the next page of responses
              schema:
                type: string
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pets'
        default:
          description: unexpected error
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
    post:
      summary: Create a pet
      operationId: createPets
      tags:
        - pets
      requestBody:
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/Pet'
        required: true
      responses:
        '201':
          description: Null response
        default:
          description: unexpected error
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
  /pets/{petId}:
    get:
      summary: Info for a specific pet
      operationId: showPetById
      tags:
        - pets
      parameters:
        - name: petId
          in: path
          required: true
          description: The id of the pet to retrieve
          schema:
            type: string
      responses:
        '200':
          description: Expected response to a valid request
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pet'
        default:
          description: unexpected error
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
components:
  schemas:
    Pet:
      type: object
      required:
        - id
        - name
      properties:
        id:
          type: integer
          format: int64
        name:
          type: string
        tag:
          type: string
    Pets:
      type: array
      maxItems: 100
      items:
        $ref: '#/components/schemas/Pet'
    Error:
      type: object
      required:
        - code
        - message
      properties:
        code:
          type: integer
          format: int32
        message:
          type: string
```

Way too much text, let's remove what our API does not have: the license, the
`tags` and the `operationId`, the `limit` parameter, the `x-next` header, the
`default` errors with their `Error` object, and the details like `format` and
`maxItems`.

```yaml
openapi: 3.0.0
info:
  version: 1.0.0
  title: Swagger Petstore
servers:
  - url: http://petstore.swagger.io/v1
paths:
  /pets:
    get:
      summary: List all pets
      responses:
        '200':
          description: A paged array of pets
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pets'
    post:
      summary: Create a pet
      requestBody:
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/Pet'
        required: true
      responses:
        '201':
          description: Null response
  /pets/{petId}:
    get:
      summary: Info for a specific pet
      parameters:
        - name: petId
          in: path
          required: true
          description: The id of the pet to retrieve
          schema:
            type: string
      responses:
        '200':
          description: Expected response to a valid request
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pet'
components:
  schemas:
    Pet:
      type: object
      required:
        - id
        - name
      properties:
        id:
          type: integer
        name:
          type: string
        tag:
          type: string
    Pets:
      type: array
      items:
        $ref: '#/components/schemas/Pet'
```

Much more simple to read, so here what stays at the top level:

- `openapi`, the version of the format, not the one of our API.
- `info`, the name and the version of our API.
- `servers`, where the API can be reached.
- `paths`, our routes.
- `components`, the objects that we describe once to reuse them everywhere.

Into `paths` we have one block for each path and then for each method, here
`get` and `post`. A parameter that is into the url is written with braces,
`/pets/{petId}`, where Express writes `/pets/:petId`.

Each method has a `summary` (one sentence that says what it does), what it
receives and its `responses`, one for each status code that it can answer.

```yaml
      parameters:
        - name: petId
          in: path
          required: true
          description: The id of the pet to retrieve
          schema:
            type: string
```

What it receives outside of the body goes into `parameters`, with `in` saying
where it is: `path` for a piece of the url, `query` for what is after the `?`.

```yaml
      requestBody:
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/Pet'
        required: true
```

And the body goes into `requestBody`. Here is the answer to our question of
the beginning: the body is mandatory, it must be sent as `application/json`,
and it looks like a `Pet`.

The `$ref` is a link to another part of the file, so we don't write the `Pet`
again each time. `#/components/schemas/Pet` is simply the path to follow from
the top of the file: `components`, then `schemas`, then `Pet`. Same idea for
`Pets`, an array where each item is a `Pet`.

#### Adjust it to our API

Now let's put our own values: the title, the url of our server, the `petId`
that is a number, the pet that we send back after the creation, and the two
errors that our code can answer, `400` and `404`. Here is the whole
`openapi.yml`:

```yaml
openapi: 3.0.0
info:
  version: 1.0.0
  title: Pet store
servers:
  - url: http://localhost:8080
paths:
  /pets:
    get:
      summary: List all pets
      responses:
        '200':
          description: An array of pets
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pets'
    post:
      summary: Create a pet
      requestBody:
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/Pet'
        required: true
      responses:
        '201':
          description: The created pet
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pet'
        '400':
          description: The name is missing
  /pets/{petId}:
    get:
      summary: Info for a specific pet
      parameters:
        - name: petId
          in: path
          required: true
          description: The id of the pet to retrieve
          schema:
            type: integer
      responses:
        '200':
          description: The pet
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pet'
        '404':
          description: No pet with this id
components:
  schemas:
    Pet:
      type: object
      required:
        - id
        - name
      properties:
        id:
          type: integer
          readOnly: true
          example: 1
        name:
          type: string
          example: Rex
        tag:
          type: string
          example: dog
    Pets:
      type: array
      items:
        $ref: '#/components/schemas/Pet'
```

We also added two things into the `Pet`:

- `example`, a real value for each field, way more clear than "a string".
- `readOnly: true` on the `id`, it's our server that chooses it, so it is
  into the answers but not into what we send.

>[!NOTE]
>You will hear both names: OpenAPI is the format of the file, Swagger is the
>name of the tools around it (and the old name of the format).
>
>See more here: https://swagger.io/docs/specification/v3_0/about/

#### Show it into a page

We have our file, tho nobody wants to read 75 lines of YAML to create a pet.
Let's look into the page of
[swagger-ui-express](https://www.npmjs.com/package/swagger-ui-express), the
package that serves Swagger UI from an Express server. If you go down to the
"Load swagger from yaml file" part you can see:

>To load your swagger specification yaml file you need to use a module able to
>convert yaml to json; for instance `yaml`.
>
>```
>const file  = fs.readFileSync('./swagger.yaml', 'utf8')
>const swaggerDocument = YAML.parse(file)
>
>app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
>```
>
>https://www.npmjs.com/package/swagger-ui-express

So we need two packages:

```shell
npm i swagger-ui-express yaml
```

From there we know how to load our file, let's put it into our `server.js`
with our file name, and `/docs` as the path of the page:

```js
// server.js
import fs from 'fs'
import express from 'express'
import swaggerUi from 'swagger-ui-express'
import YAML from 'yaml'

const app = express()
const port = process.env.PORT || 8080

const pets = [
    { id: 1, name: 'Rex', tag: 'dog' },
]

const file = fs.readFileSync('./openapi.yml', 'utf8')
const swaggerDocument = YAML.parse(file)

app.use(express.json())
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument))

app.get('/pets', (req, res) => {
    return res.status(200).json(pets)
})

app.post('/pets', (req, res) => {
    const name = req.body?.name
    const tag = req.body?.tag

    if (!name) {
        return res.sendStatus(400)
    }

    const pet = { id: pets.length + 1, name, tag }

    pets.push(pet)

    return res.status(201).json(pet)
})

app.get('/pets/:petId', (req, res) => {
    const pet = pets.find((pet) => pet.id === Number(req.params.petId))

    if (!pet) {
        return res.sendStatus(404)
    }

    return res.status(200).json(pet)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

`YAML.parse` turns our file into an object, `swaggerUi.serve` gives the files
of the page (its HTML, its CSS...) and `swaggerUi.setup` fills the page with
our object.

```shell
node server.js
```

Open http://localhost:8080/docs into your browser: the title `Pet store` is at
the top, then our server, then one line for each of our 3 routes with its
method and its summary, and at the bottom the `Schemas` with our `Pet` and
`Pets`.

>[!WARNING]
>The YAML is strict with the indentation, with one space too much before
>`version` the server does not start anymore:
>
>```txt
>YAMLParseError: All mapping items must start at the same column at line 4, column 1:
>```
>
>And if a `$ref` points to something that does not exist, open the route that
>uses it, the page shows an `Errors` block at its top:
>
>```txt
>Resolver error at paths./pets.get.responses.200.content.application/json.schema.$ref
>Could not resolve reference: Could not resolve pointer: /components/schemas/Petss does not exist in document
>```
>
>Both give the place of the mistake, the line into the file (or the one next to
>it) for the first and the path into the file for the second.

#### Try it out

The interesting part is that this page is not only text. Click on the
`POST /pets` line, it opens and shows the body to send (with our examples and
without the `id`) and the possible answers, `201` and `400`.

Then click on the `Try it out` button at the right, the body becomes a text
that you can modify, and click on `Execute`. Under `Server response` you can
see the real answer of our API:

```json
{
  "id": 2,
  "name": "Rex",
  "tag": "dog"
}
```

The page also gives the `curl` command that it used:

```shell
curl -X 'POST' \
  'http://localhost:8080/pets' \
  -H 'accept: */*' \
  -H 'Content-Type: application/json' \
  -d '{
  "name": "Rex",
  "tag": "dog"
}'
```

So, why did our `curl` of the beginning fail ? We can easily see that the
`-H 'Content-Type: application/json'` was missing, and that the body was not
JSON. Our front developer has the answer without opening the `server.js`.

>[!WARNING]
>This page is public like the rest of the API, everybody can read it.
>**NEVER** put a real password or a real token into an `example`.

#### Keep it true

Our team wants to filter the pets by tag, so let's change the first route
into the `server.js`:

```js
app.get('/pets', (req, res) => {
    const tag = req.query?.tag

    if (tag) {
        return res.status(200).json(pets.filter((pet) => pet.tag === tag))
    }

    return res.status(200).json(pets)
})
```

Restart the server and try it:

```shell
curl "http://localhost:8080/pets?tag=dog"
```

```json
[{"id":1,"name":"Rex","tag":"dog"}]
```

It works, tho open the page again: `GET /pets` still says `No parameters`. The
code changed and the documentation did not, nothing updates it for us, and a
documentation that lies is worse than no documentation.

So the documentation is a part of the route, a route is finished when both are
written. Let's add the parameter into the `get` of `/pets` into the
`openapi.yml`, as the `limit` that we removed at the beginning:

```yaml
  /pets:
    get:
      summary: List all pets
      parameters:
        - name: tag
          in: query
          required: false
          description: Only the pets with this tag
          schema:
            type: string
      responses:
        '200':
          description: An array of pets
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pets'
```

After the restart the `tag` field will be into `GET /pets` with its
description, and with `Try it out` you can fill it. So stop the server, and
just launch it again !

```shell
node server.js
```
