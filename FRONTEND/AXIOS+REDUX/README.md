# Cheat sheet for Axios & Redux

## Axios

### Preamble

[Axios](https://axios-http.com/) is a promise-based HTTP client for the
browser and Node.JS: it does the same job as `fetch`, sending requests to an
API, with a few things done for us (the JSON, the base url, the errors).

With `fetch` alone, each request needs its `JSON.stringify`, its
`Content-Type` header, its `res.json()`, and a `401` is not an error, so every
call needs its own `if (!res.ok)`. Axios does all of it once. The price is one
more dependency to ship, for something the browser already gives.

In this workshop we will write the smallest API possible for an auth page, a
`register`, a `login` and a `me` route with the users into memory, then a
React page with 2 inputs and 2 buttons that calls it with `axios`.

### Workshop

Let's start the project in one go, the `package.json`, the ES modules and the
API dependencies:

```shell
npm init -y
npm pkg set type=module
npm i express cors
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us use
`import`, and `npm i` installs [Express](https://expressjs.com/) and the `cors`
package.

#### Define the API

At the top of the project let's create a `server.js` file:

```js
// server.js
import express from 'express'
import cors from 'cors'

const app = express()
const port = process.env.PORT || 8080

app.use(cors())
app.use(express.json())

const users = [{ username: 'jean', password: 'password' }]
const sessions = {}

app.post('/register', (req, res) => {
    if (!req.body?.username || !req.body?.password)
        return res.sendStatus(400)

    if (users.some((user) => user.username === req.body.username))
        return res.sendStatus(409)

    users.push({ username: req.body.username, password: req.body.password })

    return res.sendStatus(201)
})

app.post('/login', (req, res) => {
    const user = users.find((user) => user.username === req.body?.username && user.password === req.body?.password)
    if (!user)
        return res.sendStatus(401)

    const token = crypto.randomUUID()
    sessions[token] = user.username

    return res.status(200).json({ token })
})

app.get('/me', (req, res) => {
    const token = req.headers.authorization?.replace('Bearer ', '')
    if (!sessions[token])
        return res.sendStatus(401)

    return res.status(200).json({ username: sessions[token] })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

No database here, the `users` are into an array and the `sessions` into an
object, so everything is lost when the server stops, except `jean` who is
written into the code and is here at each launch. Let's decrypt the 3 routes:

- `POST /register`, adds a user, `400` if a field is missing and `409` if the
  username is already taken.
- `POST /login`, if the username and the password are right, creates a random
  token, remembers to whom it belongs into `sessions`, and gives it back.
- `GET /me`, reads the token into the `Authorization` header and answers with
  the username, `401` if the token is unknown.

The `app.use(cors())` line is there because our page will be on another port,
we will not overexplain it, the CORS workshop is all about this line.

>[!WARNING]
>The passwords are stored as they are, **NEVER** do that outside of a workshop,
>the Web security workshop shows how to hash them with `bcrypt`.

Now you can launch your API !

```shell
node server.js
```

And from another terminal, let's log in as `jean`:

```shell
curl -X POST http://localhost:8080/login -H "Content-Type: application/json" -d '{"username": "jean", "password": "password"}'
```

```txt
{"token":"3ae4cae6-e818-4fc7-97d1-ecf8754f6ea4"}
```

Then let's ask who we are, with your own token:

```shell
curl http://localhost:8080/me -H "Authorization: Bearer 3ae4cae6-e818-4fc7-97d1-ecf8754f6ea4"
```

```txt
{"username":"jean"}
```

Without the header, the API answers `Unauthorized`.

#### Define the page

Now the front, React with Vite to serve it:

```shell
npm i react react-dom
npm i -D vite @vitejs/plugin-react
```

The React plugin lets Vite read the JSX, and its
[README](https://github.com/vitejs/vite-plugin-react/tree/main/packages/plugin-react)
gives the config to put into a `vite.config.js` file:

```js
// vite.config.js
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
    plugins: [react()],
})
```

Then an `index.html` file with only one `div` where React will draw
everything:

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Workshop auth page</title>
</head>
<body>
    <div id="root"></div>

    <script type="module" src="/src/main.jsx"></script>
</body>
</html>
```

#### Create the axios instance

Let's install it:

```shell
npm i axios
```

All our requests go to the same API, so we don't want to write
`http://localhost:8080` everywhere. Let's look into the
[axios documentation](https://axios.rest/pages/advanced/create-an-instance),
the first thing on the page is:

>```js
>const instance = axios.create({
>  baseURL: "https://api.example.com",
>  timeout: 5000,
>  headers: { "X-Custom-Header": "foobar" },
>});
>```
>
>https://axios.rest/pages/advanced/create-an-instance

An instance is an axios with its own config, we only need the `baseURL`, so
let's remove the rest and put our API into a `src/api.js` file:

```js
// src/api.js
import axios from 'axios'

export const api = axios.create({
    baseURL: 'http://localhost:8080',
})
```

From now `api.post('/login', ...)` calls `http://localhost:8080/login`.

#### Register and login

Now the page itself, into a `src/Login.jsx` file:

```jsx
// src/Login.jsx
import { useState } from 'react'

import { api } from './api.js'

const Login = () => {
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [message, setMessage] = useState('')

    const register = async () => {
        await api.post('/register', { username, password })

        setMessage('registered, you can log in')
    }

    const login = async () => {
        const res = await api.post('/login', { username, password })

        setMessage(`logged in with the token ${res.data.token}`)
    }

    return (
        <div>
            <input placeholder="username" value={username} onChange={(event) => setUsername(event.target.value)} />
            <input placeholder="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            <button onClick={register}>Register</button>
            <button onClick={login}>Login</button>
            <p>{message}</p>
        </div>
    )
}

export default Login
```

2 inputs, 2 buttons and a message. The interesting part is the 2 functions:
`api.post(url, data)` sends the object as JSON, we don't need any
`JSON.stringify` or `Content-Type` like with `fetch`, and the answer of the
API is already parsed into `res.data`.

And the `src/main.jsx` that puts it into the page:

```jsx
// src/main.jsx
import { createRoot } from 'react-dom/client'

import Login from './Login.jsx'

createRoot(document.getElementById('root')).render(<Login />)
```

To see what axios saved us, here is the same `login` with only `fetch`:

```js
const res = await fetch('http://localhost:8080/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
})
const data = await res.json()
```

Same request, and we still have to check `res.ok` ourselves. We keep axios.

Keep your API launched, and from another terminal launch your front !

```shell
npx vite
```

Open http://localhost:5173, register a `marc` with a password, then log in:
the message shows the token.

#### Handle the errors

Now log `marc` in with a wrong password. Nothing changes on the page, the old
message is still here, tho the browser console has a red error (here with
Firefox):

```txt
Uncaught (in promise) AxiosError: Request failed with status code 401
```

Our API answered `401`, and axios turned this answer into an error, thrown at
our `api.post` line. Nobody catches it, so the rest of the function is never
launched. That's a difference with `fetch`, which only fails when the API is
not reachable. Axios decides it with the `validateStatus` option:

>```js
>  validateStatus: function (status) {
>    return status >= 200 && status < 300; // default
>  },
>```
>
>https://axios-http.com/docs/req_config

So everything that is not a `2xx` is an error, and the answer of the API is
into `err.response`. Let's catch it into our 2 functions:

```jsx
    const register = async () => {
        try {
            await api.post('/register', { username, password })

            setMessage('registered, you can log in')
        } catch (err) {
            setMessage(`register failed (${err.response?.status})`)
        }
    }

    const login = async () => {
        try {
            const res = await api.post('/login', { username, password })

            setMessage(`logged in with the token ${res.data.token}`)
        } catch (err) {
            setMessage(`login failed (${err.response?.status})`)
        }
    }
```

Try again with the wrong password, the page says `login failed (401)`, and
register `marc` a second time, `register failed (409)`.

---
## Redux

### Preamble

[Redux](https://redux.js.org/) is a JavaScript library to manage a global
state: one store for the whole application, that every component can read,
and that changes only through actions. [Redux Toolkit](https://redux-toolkit.js.org/)
is the official way to write it.

Why do we need it ? With `useState` a value lives into one component, so when 2
components far from each other need it (here the logged user), it goes up to
their common parent and comes back down through every component between them, as
props, even the ones that don't care about it. React has an answer for this,
the `Context`: any component can read the value without the props. Tho when the
application grows, many components read and change the same values, and when one
of them is wrong you have no idea of who changed it. With Redux every change is
an action with a name (`login`, `logout`), written at one place, and a browser
extension, the Redux DevTools, shows the list of them.

The price is a few files and some vocabulary (slice, action, dispatch). For a
state used by one component `useState` is enough, and for one logged user the
`Context` would be enough too: we take it here because it's a small example to
learn with.

I'm using the previous part of this workshop. Once logged in, we want to show
`hello marc` and a logout button into another component, so the logged user
must be reachable from everywhere, that's the job of the store.

### Workshop

Let's look into the [Redux Quick Start](https://redux.js.org/tutorials/quick-start),
the first command is:

>```sh
>npm install @reduxjs/toolkit react-redux
>```
>
>https://redux.js.org/tutorials/quick-start#install-redux-toolkit-and-react-redux

```shell
npm i @reduxjs/toolkit react-redux
```

#### Define the store

A bit lower into the same page, the "Using Plain JavaScript" part gives a
slice, a piece of the store with its value and the functions that change it:

>```js
>import { createSlice } from '@reduxjs/toolkit'
>
>export const counterSlice = createSlice({
>  name: 'counter',
>  initialState: {
>    value: 0
>  },
>  reducers: {
>    increment: state => {
>      state.value += 1
>    },
>    decrement: state => {
>      state.value -= 1
>    },
>    incrementByAmount: (state, action) => {
>      state.value += action.payload
>    }
>  }
>})
>
>export const { increment, decrement, incrementByAmount } = counterSlice.actions
>
>export default counterSlice.reducer
>```
>
>https://redux.js.org/tutorials/quick-start#using-plain-javascript

Let's decrypt it: `initialState` is the value at the start, and each function
into `reducers` is a way to change it. `createSlice` creates an action for each
of them (`increment()`, `incrementByAmount(5)`...), and what we give to an
action arrives into `action.payload`.

With this in mind, let's bend it to our need: the state is a `token` and a
`username`, `null` at the start, and 2 reducers, `loggedIn` and `loggedOut`.
The doc puts the slice and the store into 2 files, one file is enough for us,
so let's create a `src/store.js`:

```js
// src/store.js
import { configureStore, createSlice } from '@reduxjs/toolkit'

export const authSlice = createSlice({
    name: 'auth',
    initialState: {
        token: null,
        username: null,
    },
    reducers: {
        loggedIn: (state, action) => {
            state.token = action.payload.token
            state.username = action.payload.username
        },
        loggedOut: (state) => {
            state.token = null
            state.username = null
        },
    },
})

export const { loggedIn, loggedOut } = authSlice.actions

export const store = configureStore({
    reducer: {
        auth: authSlice.reducer,
    },
})
```

We've defined here our `auth` slice, and the `store` that contains it under
the `auth` key, so from any component the logged user is
`state.auth.username`.

#### Provide the store

The store must be given to React, the doc does it with a `Provider` around
the application into the `main.jsx`. Let's do the same, around a future `App`
component:

```jsx
// src/main.jsx
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'

import App from './App.jsx'
import { store } from './store.js'

createRoot(document.getElementById('root')).render(
    <Provider store={store}>
        <App />
    </Provider>
)
```

>[!WARNING]
>If Vite is launched, the page is broken until we create the `App.jsx` a bit
>lower, don't panic, its terminal says:
>
>```txt
>Failed to resolve import "./App.jsx" from "src/main.jsx". Does the file exist?
>```

#### Log in with the store

Now, when the login works, we ask the API who we are with the token, and we
put both into the store. Here is the whole `src/Login.jsx`:

```jsx
// src/Login.jsx
import { useState } from 'react'
import { useDispatch } from 'react-redux'

import { api } from './api.js'
import { loggedIn } from './store.js'

const Login = () => {
    const dispatch = useDispatch()

    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [message, setMessage] = useState('')

    const register = async () => {
        try {
            await api.post('/register', { username, password })

            setMessage('registered, you can log in')
        } catch (err) {
            setMessage(`register failed (${err.response?.status})`)
        }
    }

    const login = async () => {
        try {
            const res = await api.post('/login', { username, password })
            const me = await api.get('/me', {
                headers: { Authorization: `Bearer ${res.data.token}` },
            })

            dispatch(loggedIn({ token: res.data.token, username: me.data.username }))
        } catch (err) {
            setMessage(`login failed (${err.response?.status})`)
        }
    }

    return (
        <div>
            <input placeholder="username" value={username} onChange={(event) => setUsername(event.target.value)} />
            <input placeholder="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            <button onClick={register}>Register</button>
            <button onClick={login}>Login</button>
            <p>{message}</p>
        </div>
    )
}

export default Login
```

Those lines are the new ones:

```jsx
            const me = await api.get('/me', {
                headers: { Authorization: `Bearer ${res.data.token}` },
            })

            dispatch(loggedIn({ token: res.data.token, username: me.data.username }))
```

The second argument of `api.get` is the config of the request, here the same
header as our `curl`. Then `dispatch` sends the `loggedIn` action to the
store, with the token and the username as payload.

#### Show the profile

The logged user is into the store, so any component can read it with
`useSelector`. Let's create a `src/Profile.jsx`:

```jsx
// src/Profile.jsx
import { useDispatch, useSelector } from 'react-redux'

import { loggedOut } from './store.js'

const Profile = () => {
    const username = useSelector((state) => state.auth.username)
    const dispatch = useDispatch()

    return (
        <div>
            <p>hello {username}</p>
            <button onClick={() => dispatch(loggedOut())}>Logout</button>
        </div>
    )
}

export default Profile
```

And the `src/App.jsx` that chooses which one to show:

```jsx
// src/App.jsx
import { useSelector } from 'react-redux'

import Login from './Login.jsx'
import Profile from './Profile.jsx'

const App = () => {
    const token = useSelector((state) => state.auth.token)

    return token ? <Profile /> : <Login />
}

export default App
```

The interesting part is that those 3 components never give anything to each
other: `Login` writes into the store, `App` and `Profile` read it, and each
time the store changes, the components that read it are drawn again.

Keep in mind that the store lives into the memory of the page, like our users
into the memory of the API: reload the page and you're logged out, restart the
API and `marc` doesn't exist anymore.

You can check that the API is still answering:

```shell
curl -X POST http://localhost:8080/login -H "Content-Type: application/json" -d '{"username": "jean", "password": "password"}'
```

Keep your API launched, then open http://localhost:5173 and log in. If your
Vite is stopped, just launch it again !

```shell
npx vite
```
