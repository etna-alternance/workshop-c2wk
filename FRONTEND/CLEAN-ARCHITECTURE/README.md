# Cheat sheet for Clean architecture

## Clean architecture

### Preamble

The clean architecture is a way to organize the code of an application,
proposed by Robert C. Martin (Uncle Bob) in 2012: the code is split into
circles, with the business rules at the center and the details (the framework,
the database, the UI) outside.

Said more simply: React, the `localStorage` or an API are tools that change
every few years, the rules of your application (here "a todo can't be empty")
should not depend on them. When they do, testing a rule needs a browser, and
changing the storage means rewriting the rules. The price is more folders and
more files for a small application: it pays when the application grows.

In this workshop we will create a todo list with [React](https://react.dev/),
first in one single component that does everything, see why we can't test its
rules, then split it into 4 folders, test the rules without React and without
a browser, and change where the todos are stored by modifying one line.

### Workshop

Let's initialize the Node.JS project and install everything the front needs
in one go:

```shell
npm init -y
npm pkg set type=module
npm i react react-dom
npm i -D vite @vitejs/plugin-react
mkdir src
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us
use `import` into our files, `react` and `react-dom` are the library, and
`vite` with its React plugin is the tool that builds and serves it. The `src`
folder is where all our code will live.

#### Configure Vite

Let's look into the
[React documentation](https://react.dev/learn/build-a-react-app-from-scratch)
to start a project from scratch, the first step is a build tool:

> [Vite](https://vite.dev/) is a build tool that aims to provide a faster and
> leaner development experience for modern web projects.
>
>```shell
>npm create vite@latest my-app -- --template react-ts
>```
>
> https://react.dev/learn/build-a-react-app-from-scratch#vite

This command creates a full project, with TypeScript, a linter, CSS, images...
Way too many files for us, so we installed only the same pieces above, and we
just need the little config files they expect.

The plugin is the thing that lets Vite read the JSX (the HTML into the
JavaScript of React), and its
[README](https://github.com/vitejs/vite-plugin-react/tree/main/packages/plugin-react)
gives the config to put into a `vite.config.js` file at the top of the
project:

```js
// vite.config.js
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
    plugins: [react()],
})
```

Then the page, an `index.html` file next to it, with only one `div` where
React will draw everything:

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Workshop clean front</title>
</head>
<body>
    <div id="root"></div>

    <script type="module" src="/src/main.jsx"></script>
</body>
</html>
```

And the `src/main.jsx` that puts our `App` component into this `div`:

```jsx
// src/main.jsx
import { createRoot } from 'react-dom/client'

import App from './App.jsx'

createRoot(document.getElementById('root')).render(<App />)
```

#### Everything in one component

Now let's write the todo list the way everybody writes it the first time, all
into one `src/App.jsx` file:

```jsx
// src/App.jsx
import { useState } from 'react'

const App = () => {
    const [todos, setTodos] = useState(() => JSON.parse(localStorage.getItem('todos') ?? '[]'))
    const [title, setTitle] = useState('')
    const [error, setError] = useState(null)

    const onSubmit = (event) => {
        event.preventDefault()

        const clean = title.trim()
        if (clean === '') {
            setError('the title is empty')
            return
        }
        if (todos.some((todo) => todo.title === clean)) {
            setError('this todo already exists')
            return
        }

        const next = [...todos, { id: crypto.randomUUID(), title: clean }]
        localStorage.setItem('todos', JSON.stringify(next))

        setTodos(next)
        setTitle('')
        setError(null)
    }

    return (
        <form onSubmit={onSubmit}>
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
            <button>Add</button>
            {error && <p>{error}</p>}

            <ul>
                {todos.map((todo) => <li key={todo.id}>{todo.title}</li>)}
            </ul>
        </form>
    )
}

export default App
```

We will not overexplain React, but this one is a basic one: 3 states (the
todos, the text of the input, the error), and an `onSubmit` launched when we
press `Enter` or `Add`. Let's look at what this `onSubmit` really does: it
applies 2 rules (a title can't be empty, the same todo can't be there twice),
saves the todos into the `localStorage` of the browser, then updates what we
see on the page.

Now you can launch your front !

```shell
npx vite
```

```txt
  VITE v8.4.3  ready in 140 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

Open http://localhost:5173, add `buy bread`, add it again, add an empty one:
the 2 rules answer `this todo already exists` and `the title is empty`. Reload
the page, the todos are still here thanks to the `localStorage`.

#### Test the rules

It works, tho the only way to check our 2 rules is to click into a browser.
Let's do like into the Unit tests workshop: take the rules out of the
component into a `src/todos.js` file, to call them from a test:

```js
// src/todos.js
export const addTodo = (title) => {
    const todos = JSON.parse(localStorage.getItem('todos') ?? '[]')

    const clean = title.trim()
    if (clean === '') {
        throw new Error('the title is empty')
    }
    if (todos.some((todo) => todo.title === clean)) {
        throw new Error('this todo already exists')
    }

    const next = [...todos, { id: crypto.randomUUID(), title: clean }]
    localStorage.setItem('todos', JSON.stringify(next))

    return next
}
```

And a test for the first rule into a `src/todos.test.js` file:

```js
// src/todos.test.js
import test from 'node:test'
import assert from 'node:assert'

import { addTodo } from './todos.js'

test('an empty title is refused', () => {
    assert.throws(() => addTodo('   '), /the title is empty/)
})
```

`assert.throws` can take a second argument, here a regular expression that the
message of the error must match. Let's put the test runner of Node.JS into the
`test` script and launch it:

```shell
npm pkg set scripts.test="node --test"
npm test
```

```txt
✖ failing tests:

test at src/todos.test.js:7:1
✖ an empty title is refused (3.240278ms)
  AssertionError [ERR_ASSERTION]: The input did not match the regular expression /the title is empty/. Input:

  'ReferenceError: localStorage is not defined'
```

Let's decrypt it: we expected `the title is empty`, and we received
`localStorage is not defined`. Our function never reached the rule, it crashed
on its first line: the `localStorage` is given by the browser, and here we are
into Node.JS.

>[!NOTE]
>With a recent Node.JS (25 and more) the `localStorage` exists but is not set
>up, so the message is a different one, for the same reason. With Node.JS 26:
>
>```txt
>"TypeError: Cannot read properties of undefined (reading 'getItem')"
>```

So our rule about a title needs a browser to be tested. And it's the same
problem the day our boss wants the todos on an API instead of the
`localStorage`: the rules are mixed with the storage, so we will rewrite them.
Moving code into another file is not enough, we need to cut the link. Remove
those 2 files:

```shell
rm src/todos.js src/todos.test.js
```

#### The Dependency Rule

Let's look into the
[original post of Uncle Bob](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html),
the whole idea is into one rule:

> The overriding rule that makes this architecture work is The Dependency
> Rule. This rule says that source code dependencies can only point inwards.
> Nothing in an inner circle can know anything at all about something in an
> outer circle.
>
> https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html

The same post gives the 4 circles, from the center to the outside: the
Entities, the Use Cases, the Interface Adapters, and the Frameworks and
Drivers. Let's make one folder for each:

```shell
mkdir src/domain src/application src/infrastructure src/ui
```

Here is where we are going, let's understand the whole structure:

```tree
src
├── domain                      # Entities: the rules of a todo itself
│   └── todo.js
├── application                 # Use Cases: what the user can do
│   ├── todos.js
│   └── todos.test.js
├── infrastructure              # Interface Adapters: where the todos are stored
│   ├── localStorageTodos.js
│   └── memoryTodos.js
├── ui                          # Frameworks: React
│   └── App.jsx
└── main.jsx                    # plugs everything together
```

Keep in mind the rule: a file can only import from a folder that is more at
the center. `ui` can import `application`, `application` can import `domain`,
and `domain` imports nothing.

#### The domain

The rule "a title can't be empty" is about a todo alone, we don't need the
other todos to check it, so it goes at the center, into `src/domain/todo.js`:

```js
// src/domain/todo.js
export const createTodo = (title) => {
    const clean = title.trim()

    if (clean === '') {
        throw new Error('the title is empty')
    }

    return { id: crypto.randomUUID(), title: clean }
}
```

No `import`, nothing about React, nothing about the `localStorage`, it's only
JavaScript: we give a title, we receive a todo or an error.

#### The use cases

The rule "the same todo can't be there twice" needs the other todos, so it
needs a storage. This part seems difficult, but we simply ask for the storage
as an argument instead of using the `localStorage`, into
`src/application/todos.js`:

```js
// src/application/todos.js
import { createTodo } from '../domain/todo.js'

export const listTodos = (repository) => repository.getAll()

export const addTodo = (repository, title) => {
    const todo = createTodo(title)
    const todos = repository.getAll()

    if (todos.some((other) => other.title === todo.title)) {
        throw new Error('this todo already exists')
    }

    repository.saveAll([...todos, todo])

    return todo
}
```

We've defined here the 2 things that the user can do, list the todos and add
one. The `repository` is any object with a `getAll` and a `saveAll` function,
our use cases have no idea of what is behind.

The interesting part is that the inner circle says what it needs (a
`getAll` and a `saveAll`), and it's the outer circle that gives it. That's how
we respect the rule: `application` only imports `domain`.

#### The storages

Now the outside, the objects that really store the todos. The first one with
the `localStorage`, into `src/infrastructure/localStorageTodos.js`:

```js
// src/infrastructure/localStorageTodos.js
export const localStorageTodos = {
    getAll: () => JSON.parse(localStorage.getItem('todos') ?? '[]'),
    saveAll: (todos) => localStorage.setItem('todos', JSON.stringify(todos)),
}
```

It's the same 2 lines that were into our component, and now it's the only
file of the project that knows the `localStorage`.

And a second one that keeps the todos into a variable, into
`src/infrastructure/memoryTodos.js`:

```js
// src/infrastructure/memoryTodos.js
export const memoryTodos = (todos = []) => ({
    getAll: () => todos,
    saveAll: (next) => {
        todos = next
    },
})
```

Same as the previous, a `getAll` and a `saveAll`, but this time the todos are
lost when the page is closed. It looks useless, tho it works everywhere, even
into Node.JS, and that's exactly what our tests need.

#### The UI

Let's move our component into its folder:

```shell
mv src/App.jsx src/ui/App.jsx
```

And remove from it everything that is not the display, the rules and the
`localStorage` are replaced by our use cases:

```jsx
// src/ui/App.jsx
import { useState } from 'react'

import { addTodo, listTodos } from '../application/todos.js'

const App = ({ repository }) => {
    const [todos, setTodos] = useState(() => listTodos(repository))
    const [title, setTitle] = useState('')
    const [error, setError] = useState(null)

    const onSubmit = (event) => {
        event.preventDefault()

        try {
            addTodo(repository, title)
        } catch (err) {
            setError(err.message)
            return
        }

        setTodos(listTodos(repository))
        setTitle('')
        setError(null)
    }

    return (
        <form onSubmit={onSubmit}>
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
            <button>Add</button>
            {error && <p>{error}</p>}

            <ul>
                {todos.map((todo) => <li key={todo.id}>{todo.title}</li>)}
            </ul>
        </form>
    )
}

export default App
```

The `onSubmit` has now only one job: call `addTodo`, show the error if there is
one, otherwise refresh the list. And the `repository` comes from outside, as a
prop of the component.

So who gives it ? The `src/main.jsx`, it's the only file that knows
everybody, it chooses the storage and gives it to the `App`:

```jsx
// src/main.jsx
import { createRoot } from 'react-dom/client'

import App from './ui/App.jsx'
import { localStorageTodos } from './infrastructure/localStorageTodos.js'

createRoot(document.getElementById('root')).render(<App repository={localStorageTodos} />)
```

>[!NOTE]
>Giving to a function (or a component) the things it needs, instead of
>letting it import them, has a name: the dependency injection.
>
>See more here: https://en.wikipedia.org/wiki/Dependency_injection

Reload the page: same todos, same errors, the user sees no difference.

#### Test the rules again

Now let's test our use cases, with the storage into memory, into
`src/application/todos.test.js`:

```js
// src/application/todos.test.js
import test from 'node:test'
import assert from 'node:assert'

import { addTodo, listTodos } from './todos.js'
import { memoryTodos } from '../infrastructure/memoryTodos.js'

test('a todo is added', () => {
    const repository = memoryTodos()

    addTodo(repository, '  buy bread  ')

    assert.deepStrictEqual(listTodos(repository).map((todo) => todo.title), ['buy bread'])
})

test('an empty title is refused', () => {
    assert.throws(() => addTodo(memoryTodos(), '   '), /the title is empty/)
})

test('a todo already there is refused', () => {
    const repository = memoryTodos()

    addTodo(repository, 'buy bread')

    assert.throws(() => addTodo(repository, 'buy bread'), /this todo already exists/)
})
```

Each test creates its own empty storage, so they never share their todos.

```shell
npm test
```

```txt
✔ a todo is added (6.463625ms)
✔ an empty title is refused (0.594013ms)
✔ a todo already there is refused (0.234829ms)
ℹ tests 3
ℹ suites 0
ℹ pass 3
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 170.962953
```

Same rules as before, and this time no browser, no React, no `localStorage`.

You can check that the Dependency Rule is respected, looking at what imports
the center:

```shell
grep -rn "import" src/domain src/application/todos.js
```

```txt
src/application/todos.js:2:import { createTodo } from '../domain/todo.js'
```

One line: `domain` imports nothing, and `application` only imports `domain`.
We didn't look at the `todos.test.js`, it imports the `memoryTodos` and that's
fine: a test is like the `main.jsx`, it stands outside and plugs a storage.

#### Change the storage

Let's pretend that from now we want the todos into memory, into the
`src/main.jsx` we only replace the storage:

```jsx
// src/main.jsx
import { createRoot } from 'react-dom/client'

import App from './ui/App.jsx'
import { memoryTodos } from './infrastructure/memoryTodos.js'

createRoot(document.getElementById('root')).render(<App repository={memoryTodos()} />)
```

Add some todos, the rules still answer, and reload: the list is empty, the
todos were into memory. We changed the storage of the whole application, and
we didn't touch the rules, the use cases or the component.

>[!NOTE]
>With an API as a storage it's a bit more work: an API answers later, so
>`getAll` and `saveAll` would give promises, and we would have to add some
>`await` into the use cases and the component. Tho the rules of the `domain`
>would still not move.

Put back the `localStorageTodos` into the `src/main.jsx`, then check the
tests one last time:

```shell
npm test
```

And if everything is green, just launch it !

```shell
npx vite
```
