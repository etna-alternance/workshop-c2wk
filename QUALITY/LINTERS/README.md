# Cheat sheet for Linters

## Linters

### Preamble

A linter is a tool that reads your source code without running it and tells you
what looks wrong: a variable that is never used, a `==` that should be a `===`,
a style that is not the one of the team.

Said more simply: it is a spell checker for code. Without it, those mistakes
are found by the tests (if you wrote a test for that exact case), by the
reviewer (who has better things to do than counting unused variables) or by the
users. With it, they are found while you type, for free, and the same way for
the whole team. The price: a config to write, and some rules that you will
disagree with, so you choose which ones are on.

In this workshop we will create a small `Node.JS` shop API that is full of
problems on purpose, then find and fix them with [ESLint](https://eslint.org/),
the linter of `JavaScript`, and put it behind one command: `npm run lint`.

### Workshop

Let's create a folder, initialize the Node.JS project into it and install
[Express](https://expressjs.com/), all in one go:

```shell
mkdir linters
cd linters
npm init -y
npm pkg set type=module scripts.start="node server.js" scripts.test="node --test"
npm i express
```

`npm init -y` writes the `package.json`, `npm pkg set` fills it (`type=module`
lets us use `import`, and `scripts.test` is the test runner of Node.JS, so `npm
test` works) and `npm i express` installs Express.

#### Define the project

We need some code to lint, and we will write it badly. In the blocks of this
workshop, the first line (`// cart.js`) is only the name of the file, don't copy
it. First the `cart.js` that you already know from the unit tests workshop,
it's the only clean file:

```js
// cart.js
export const total = (items) => {
    let result = 0

    for (const item of items) {
        if (item.quantity < 0) {
            throw new Error('quantity must be positive')
        }

        result += item.price * item.quantity
    }

    return Math.round(result * 100) / 100
}
```

And a small `cart.test.js` next to it, like in the unit tests workshop:

```js
// cart.test.js
import { test } from 'node:test'
import assert from 'node:assert'

import { total } from './cart.js'

test('total of 2 items', () => {
    assert.strictEqual(
        total([
            { price: 10, quantity: 2 },
            { price: 5, quantity: 1 },
        ]),
        25,
    )
})

test('a negative quantity is refused', () => {
    assert.throws(() => {
        total([{ price: 10, quantity: -1 }])
    })
})
```

Now the `shipping.js`, it computes the price of the delivery. It works, tho it
is written with a `var`, a variable that nobody uses, a `==` and way
too many `if` into each other:

```js
// shipping.js
export const shipping = (weight, country, express) => {
  var rate = 0
  if (weight > 0) {
    if (country == 'FR') {
      if (express) {
        if (weight <= 20) {
          return 15
        } else {
          return 30
        }
      } else {
        if (weight <= 20) {
          return 5
        } else {
          return 10
        }
      }
    } else {
      if (express) {
        if (weight <= 20) {
          return 40
        } else {
          return 80
        }
      } else {
        if (weight <= 20) {
          return 20
        } else {
          return 40
        }
      }
    }
  }
  return 0
}
```

Then the `app.js` with our routes. A quote and an invoice are the same thing
except for the title, so we copy and paste the whole route
(that never ends well). We also forgot a token of GitHub into the code, it's a
fake one, but it looks like a real one:

```js
// app.js
import express from 'express'
import { total } from './cart.js'
import { shipping } from './shipping.js'

export const app = express()

const adminToken = "ghp_aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1eF3hJ5";

app.get('/quote', (req, res) => {
    const items = JSON.parse(req.query.items || '[]')
    const amount = total(items)
    const delivery = shipping(Number(req.query.weight), req.query.country, req.query.express == 'yes')
    const tax = amount * 0.2
    const all = amount + tax + delivery
    const label = 'Quote for ' + items.length + ' items'
    const rounded = Math.round(all * 100) / 100
    return res.status(200).json({ label, amount, tax, delivery, all, rounded })
})

app.get('/invoice', (req, res) => {
    const items = JSON.parse(req.query.items || '[]')
    const amount = total(items)
    const delivery = shipping(Number(req.query.weight), req.query.country, req.query.express == 'yes')
    const tax = amount * 0.2
    const all = amount + tax + delivery
    const label = 'Invoice for ' + items.length + ' items'
    const rounded = Math.round(all * 100) / 100
    return res.status(200).json({ label, amount, tax, delivery, all, rounded })
})

app.get('/admin', (req, res) => {
    if (req.query.token == adminToken) {
        return res.sendStatus(200)
    }
    return res.sendStatus(401)
})
```

The `server.js` that starts it:

```js
// server.js
import { app } from './app.js'

const port = process.env.PORT || 8080

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Let's check that the code runs, our tests are green:

```shell
npm test
```

```txt
...
# tests 2
# suites 0
# pass 2
# fail 0
...
```

What matters: 2 tests pass.

#### ESLint

Let's use the way recommended by [ESLint](https://eslint.org/docs/latest/use/getting-started),
its own init command, it asks a few questions and writes the config for us:

```shell
npm init @eslint/config@latest
```

You will answer (first `y` if npm asks `Ok to proceed?`):

- `What do you want to lint?`: `JavaScript`.
- `How would you like to use ESLint?`: `To check syntax and find problems`.
- `What type of modules does your project use?`: `JavaScript modules
  (import/export)`.
- `Which framework does your project use?`: `None of these` (the highlighted
  one is `React`, move to the other).
- `Does your project use TypeScript?`: `No`.
- `Where does your code run?`: `Node` (use the space bar to select it, and to
  unselect `Browser`, that is already selected).
- `Would you like to install them now?`: `Yes`.
- `Which package manager do you want to use?`: `npm`.

It installed `eslint` into the `devDependencies` of the `package.json` (those
are the tools only needed while we work, not into production) and created the
`eslint.config.js`:

```js
import js from "@eslint/js";
import globals from "globals";
import { defineConfig } from "eslint/config";

export default defineConfig([
  { files: ["**/*.{js,mjs,cjs}"], plugins: { js }, extends: ["js/recommended"], languageOptions: { globals: globals.node } },
]);
```

It's all on one line, so let's cut it in pieces to read it. We also turn on
3 rules ourselves into a `rules` block, because `js/recommended` is only the
list of real mistakes (a variable never used...), and the `==`, the `var` and
the string concatenation are a matter of taste:

```js
// eslint.config.js
import js from '@eslint/js'
import globals from 'globals'
import { defineConfig } from 'eslint/config'

export default defineConfig([
    {
        files: ['**/*.js'],
        plugins: { js },
        extends: ['js/recommended'],
        languageOptions: { globals: globals.node },
        rules: {
            eqeqeq: 'error',
            'no-var': 'error',
            'prefer-template': 'error',
        },
    },
])
```

We've kept only what we need: `files` tells which files are linted (here all the
`.js`), `extends: ['js/recommended']` is the recommended list, `globals.node`
tells ESLint that `process` or `console` exist (otherwise they would be errors),
and the value of a rule is `'off'`, `'warn'` or `'error'` (only an `error` makes
the command fail). The list of all the rules is [here](https://eslint.org/docs/latest/rules/).
Let's launch it:

```shell
npx eslint .
```

```txt
/home/etna/linters/app.js
  12:94  error  Expected '===' and instead saw '=='  eqeqeq
  15:19  error  Unexpected string concatenation      prefer-template
  23:94  error  Expected '===' and instead saw '=='  eqeqeq
  26:19  error  Unexpected string concatenation      prefer-template
  32:25  error  Expected '===' and instead saw '=='  eqeqeq

/home/etna/linters/shipping.js
  2:3   error  Unexpected var, use let or const instead   no-var
  2:7   error  'rate' is assigned a value but never used  no-unused-vars
  4:17  error  Expected '===' and instead saw '=='        eqeqeq

✖ 8 problems (8 errors, 0 warnings)
  3 errors and 0 warnings potentially fixable with the `--fix` option.
```

Every line is the `line:column`, the message and the name of the rule. The
last sentence is interesting: 3 of them can be fixed by ESLint itself.

```shell
npx eslint . --fix
```

The `var` became a `let` and the concatenations became template strings (5
problems are still there). The `==` are not fixed because ESLint can't be sure
that `===` does the same thing (`'1' == 1` is true, `'1' === 1` is not), so you
have to choose. Here we know that we compare strings, so let's fix them, and
remove the unused variable, with `sed` if you are lazy (on macOS write `sed -i
''` instead of `sed -i`):

```shell
sed -i '/let rate = 0/d' shipping.js
sed -i 's/ == / === /' shipping.js app.js
npx eslint .
```

No output, no news is good news.

#### One linter per language

ESLint only reads `JavaScript`. Every language has its own linter, with the same
idea: rules, an error with the line and the id of the rule, and often a fix.
Let's try two more.

[hadolint](https://github.com/hadolint/hadolint) lints a `Dockerfile`. Let's
write one for our `server.js`, with a few mistakes:

```dockerfile
# Dockerfile
FROM node
WORKDIR app
COPY package*.json ./
RUN npm install
COPY . .
CMD node server.js
```

Its doc has a way to run it with Docker, nothing to install:

> Just pipe your `Dockerfile` to `docker run`:
> `docker run --rm -i hadolint/hadolint < Dockerfile`

https://github.com/hadolint/hadolint#how-to-use

We pin the version of the image, and `--no-color` keeps the output plain:

```shell
docker run --rm -i hadolint/hadolint:v2.14.0 hadolint --no-color - < Dockerfile
```

```txt
-:1 DL3006 warning: Always tag the version of an image explicitly
-:2 DL3000 error: Use absolute WORKDIR
-:6 DL3025 warning: Use arguments JSON notation for CMD and ENTRYPOINT arguments
```

Same shape as ESLint (the file is `-` because we sent it by the standard
input), but no `--fix` here, so let's fix them by hand: `node:26-alpine`,
`/app` and a list for the `CMD`:

```dockerfile
# Dockerfile
FROM node:26-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
CMD ["node", "server.js"]
```

Launch the same command again, nothing is printed.

[Stylelint](https://stylelint.io/) lints CSS. Let's write a small `style.css`
with a few mistakes:

```css
/* style.css */
.price {
    color: #ffffff;
    margin: 0px;
}

.price {
    font-weight: bold;
}
```

Its getting started page says to extend a shared config,
`stylelint-config-standard`:

> Create a `stylelint.config.mjs` configuration file in the root of your
> project [...] Add the related dependencies: `npm add -D stylelint
> stylelint-config-standard` [...] Run Stylelint on all the CSS files in your
> project: `npx stylelint "**/*.css"`

https://github.com/stylelint/stylelint/blob/main/docs/user-guide/get-started.md

So let's do the same (with a `.js` config, our project is already in modules):

```shell
npm i -D stylelint stylelint-config-standard
```

```js
// stylelint.config.js
export default {
    extends: ['stylelint-config-standard'],
}
```

```shell
npx stylelint "**/*.css"
```

```txt
style.css
  2:12  ✖  Expected "#ffffff" to be "#fff"                    color-hex-length
  3:14  ✖  Disallowed unit                                    length-zero-no-unit
  6:1   ✖  Duplicate selector ".price", first used at line 1  no-duplicate-selectors

✖ 3 problems (3 errors, 0 warnings)
  2 errors potentially fixable with the "--fix" option.
```

Same shape again, and this one has a `--fix`. Let's use it, then merge the two
`.price` by hand:

```shell
npx stylelint "**/*.css" --fix
```

```css
/* style.css */
.price {
    color: #fff;
    margin: 0;
    font-weight: bold;
}
```

The same idea exists for the other languages (`ShellCheck` for shell, `flake8`
for Python...), so on a new language, look for its linter first.

#### Our own lint command

Everybody's first idea is to type `npm lint`, but it does not exist (`Unknown
command: "lint"`), `npm` does not know what a linter is. What it has is `npm
run <name>`, that launches the script `<name>` of the `package.json`. So let's
write the `lint` script ourselves, it's the same for everybody (and for a CI,
see the GitHub Actions workshop), and it runs our 3 linters one after the
other (the `&&` stops at the first one that fails):

```shell
npm pkg set scripts.lint='eslint . && stylelint "**/*.css" && docker run --rm -i hadolint/hadolint:v2.14.0 hadolint --no-color - < Dockerfile'
npm run lint
```

```txt
> linters@1.0.0 lint
> eslint . && stylelint "**/*.css" && docker run --rm -i hadolint/hadolint:v2.14.0 hadolint --no-color - < Dockerfile

```

The exit code is `0` when all is fine and not `0` when there is an error, that's
what a CI looks at.
