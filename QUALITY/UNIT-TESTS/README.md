# Cheat sheet for Unit tests

## Unit tests

### Preamble

Unit testing is a form of software testing by which isolated source code is
tested to validate expected behavior.

Said more simply: a unit test is a small piece of code that calls one function
of your project with known values and checks that the answer is the expected
one. You write it once, and then a machine checks it for you each time the code
changes.

So why not just launch the app and click ? Because you do it once, and then
the code changes: each new feature can break an old one without a sound, and
nobody is going to check by hand the 40 cases of a shop after each change. A
unit test costs a few lines once, and gives you the same check in a few
milliseconds, as often as you want, and for everyone who touches the project.
The price is that the tests are code too: they have to be written and
maintained, and a green test only says that the cases that we thought of work.

In this workshop we will write a small `cart.js` module for a shop, test it
with the test runner of `Node.JS`, break it on purpose to see the tests catch
it, find a real bug thanks to a new test, fake a payment and measure what our
tests really cover.

### Workshop

Initialize the Node.JS project creating the `package.json`:

```shell
npm init -y
npm pkg set type=module
```

`npm init -y` writes the `package.json` with the default answers, and `npm pkg
set type=module` lets us use `import` into our files.

If you look into the `package.json`, npm already gave us a `test` script, so
let's launch it:

```shell
npm test
```

```txt
> unit-test@1.0.0 test
> echo "Error: no test specified" && exit 1

Error: no test specified
```

An error, but keep your calm, it only says the truth: we have no test yet. We
will come back into this script later.

#### Define the project

We need something to test, so let's create a `cart.js` file with one function
that computes the total of a cart:

```js
// cart.js
export const total = (items) => {
    let result = 0

    for (const item of items) {
        result += item.price * item.quantity
    }

    return result
}
```

#### Write the first test

A unit test is a function that throws if something is wrong. Node.JS has a test
runner for it, let's scrap the doc:
- https://nodejs.org/api/test.html

>Tests created via the `test` module consist of a single function that is
>processed in one of three ways:
>
>1. A synchronous function that is considered failing if it throws an
>   exception, and is considered passing otherwise.
>
>https://nodejs.org/api/test.html#test-runner

And the `assert` module of Node.JS gives the functions that throw, like
`assert.strictEqual(a, b)`: if `a` is not equal to `b`, it throws. So we only
have to put an `assert` into a `test` with a name. Let's create a `cart.test.js`
file next to the `cart.js`, with one test for a cart of 2 items and one for an
empty cart:

```js
// cart.test.js
import test from 'node:test'
import assert from 'node:assert'

import { total } from './cart.js'

test('total of 2 items', () => {
    assert.strictEqual(total([
        { price: 10, quantity: 2 },
        { price: 5, quantity: 1 },
    ]), 25)
})

test('total of an empty cart is 0', () => {
    assert.strictEqual(total([]), 0)
})
```

A bit lower into the same page we can find how to launch them:

>The Node.js test runner can be invoked from the command line by passing the
>`--test` flag:
>
>```
>node --test
>```
>
>By default, Node.js will run all files matching these patterns:
>
>- `**/*.test.{cjs,mjs,js}`
>
>https://nodejs.org/api/test.html#running-tests-from-the-command-line

Our file ends with `.test.js`, so Node.JS will find it alone. From there we
can replace the `test` script of the `package.json`:

```shell
npm pkg set scripts.test="node --test"
```

```shell
npm test
```

```txt
✔ total of 2 items (0.690916ms)
✔ total of an empty cart is 0 (0.08585ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 53.942791
```

Each test has its line with its name, and we have the count at the end. Nothing
was printed by our code, the machine read the answers for us.

>[!NOTE]
>[Jest](https://jestjs.io/), [Vitest](https://vitest.dev/) and
>[Mocha](https://mochajs.org/) are other test runners that you will meet into
>a lot of projects. The idea and the words are the same (a `test` with a name
>and a function that throws or not), but the one of Node.JS is already here,
>so we have nothing to install.

#### Break the code

This is what the tests are for, a test that never fails proves nothing. Let's
pretend that someone "improves" our function, replace the `*` by a `+` into the
`cart.js`:

```js
// cart.js
export const total = (items) => {
    let result = 0

    for (const item of items) {
        result += item.price + item.quantity
    }

    return result
}
```

```shell
npm test
```

```txt
✖ total of 2 items (1.350232ms)
✔ total of an empty cart is 0 (0.107581ms)
ℹ tests 2
ℹ suites 0
ℹ pass 1
ℹ fail 1
...
✖ failing tests:

test at cart.test.js:7:1
✖ total of 2 items (1.350232ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

  18 !== 25

      at TestContext.<anonymous> (file:///home/you/unit-test/cart.test.js:8:12)
...
```

The change is caught in a few milliseconds, nobody had to open the shop to see
that the totals are wrong. Only 2 lines matter:

- `18 !== 25`, what our function answered, and what we expected.
- `cart.test.js:8:12`, the file, the line and the column of the `assert` that
  failed.

Look also at the report, the other test was launched and is still green, the
runner does not stop at the first failure.

Put the `*` back into the `cart.js`.

#### Find a bug

Until now we tested the easy case. The interesting part of unit tests is the
other cases, the ones that you would not try by hand. Let's add a test with a
price that is not a round number, at the end of the `cart.test.js`:

```js
test('total of 3 items at 0.1', () => {
    assert.strictEqual(total([
        { price: 0.1, quantity: 3 },
    ]), 0.3)
})
```

```shell
npm test
```

```txt
✔ total of 2 items (1.768605ms)
✔ total of an empty cart is 0 (0.146547ms)
✖ total of 3 items at 0.1 (2.826657ms)
ℹ tests 3
ℹ suites 0
ℹ pass 2
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 200.055103

✖ failing tests:

test at cart.test.js:18:1
✖ total of 3 items at 0.1 (2.826657ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  + actual - expected

  + 0.30000000000000004
  - 0.3
       ^
```

We did not break anything this time, the bug was already here: a computer
does not count like us with decimal numbers, and our shop was going to print
`0.30000000000000004` on a bill.

Let's fix it, rounding the result to the cent into the `cart.js`:

```js
// cart.js
export const total = (items) => {
    let result = 0

    for (const item of items) {
        result += item.price * item.quantity
    }

    return Math.round(result * 100) / 100
}
```

Launch `npm test` again, the 3 tests are green. And from now, if someone
removes this `Math.round` because it looks useless, the test will tell them.

#### Test an error

A cart with a negative quantity makes no sense, and today our function accepts
it and gives a negative total. We want it to throw an error instead.

This time let's write the test first, before the code, at the end of the
`cart.test.js`:

```js
test('a negative quantity is refused', () => {
    assert.throws(() => {
        total([
            { price: 10, quantity: -1 },
        ])
    })
})
```

`assert.throws` is the opposite of the others, it takes a function and fails
if this function does not throw.

```shell
npm test
```

```txt
✖ failing tests:

test at cart.test.js:24:1
✖ a negative quantity is refused (1.16778ms)
  AssertionError [ERR_ASSERTION]: Missing expected exception.
```

It's red and that's what we wanted, now we know that our test is able to
fail. So let's write the code that makes it green, into the `cart.js`:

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

Launch `npm test` again, 4 tests, 4 green.

>[!NOTE]
>Writing the test before the code has a name, the Test Driven Development
>(TDD): a test that is red, the smallest code that makes it green, and again.
>
>See more here: https://en.wikipedia.org/wiki/Test-driven_development

#### Fake the payment

Now our shop must be paid, so let's add a `checkout` function at the end of
the `cart.js`:

```js
export const checkout = async (items, pay) => {
    const amount = total(items)

    if (amount === 0) {
        throw new Error('cart is empty')
    }

    await pay(amount)

    return { paid: amount }
}
```

`pay` is a function that we receive, into the real shop it's the one that
calls the bank. And here is the problem: we don't want to call the bank each
time we launch the tests, a unit test only tests our code, not the internet
and not the bank.

So we will give a fake `pay` to our function. The test runner has a `mock`
object for it, let's change the first and the last import at the top of the
`cart.test.js`:

```js
import { test, mock } from 'node:test'
import assert from 'node:assert'

import { total, checkout } from './cart.js'
```

And add the test at the end of the file:

```js
test('checkout pays the total', async () => {
    const pay = mock.fn()

    const result = await checkout([
        { price: 10, quantity: 2 },
        { price: 5, quantity: 1 },
    ], pay)

    assert.deepStrictEqual(result, { paid: 25 })
    assert.strictEqual(pay.mock.callCount(), 1)
    assert.deepStrictEqual(pay.mock.calls[0].arguments, [25])
})
```

Let's decrypt it:

- `mock.fn()` creates a function that does nothing, but that remembers each
  time it was called and with which arguments.
- `pay.mock.callCount()`, how many times it was called, here we want to be
  paid once, not zero and not twice.
- `pay.mock.calls[0].arguments`, the arguments of the first call, here the
  amount `25`.

>[!WARNING]
>`strictEqual` works for numbers and strings, tho two objects are never
>strictly equal even if they contain the same thing, and the test fails with:
>
>```txt
>AssertionError [ERR_ASSERTION]: ... same structure but are not reference-equal:
>```
>
>For the objects and the arrays use `deepStrictEqual`, it compares what is
>inside.

Launch `npm test` again, 5 tests are green and nobody was charged.

#### Measure the coverage

We have 5 tests, but did we test everything ? The test runner can tell which
lines of our code were executed by the tests, this is the coverage:

```shell
node --test --experimental-test-coverage
```

```txt
ℹ start of coverage report
ℹ ----------------------------------------------------------
ℹ file      | line % | branch % | funcs % | uncovered lines
ℹ ----------------------------------------------------------
ℹ cart.js   |  92.31 |    87.50 |  100.00 | 20-21
ℹ ----------------------------------------------------------
ℹ all files |  92.31 |    87.50 |  100.00 | 
ℹ ----------------------------------------------------------
ℹ end of coverage report
```

The report is printed after the tests, with one line for each file. `92.31`
percent of the lines of the `cart.js` were executed, and the last column says
which ones were not: `20-21`. If you look into the file, it's the
`throw new Error('cart is empty')`, we never tried to check out an empty cart.

>[!NOTE]
>With Node.JS 22 the report also has a line for the `cart.test.js` file, the
>recent versions only show our code.

Let's add the missing test at the end of the `cart.test.js`:

```js
test('checkout refuses an empty cart', async () => {
    const pay = mock.fn()

    await assert.rejects(checkout([], pay))

    assert.strictEqual(pay.mock.callCount(), 0)
})
```

Same as `assert.throws`, but for an `async` function: `assert.rejects` fails
if the function does not end with an error. And we also check that the bank
was not called for nothing.

>[!WARNING]
>Keep in mind that the coverage only says that a line was executed, not that
>it's right. Before our `0.1` test the `total` function was already covered
>at 100% and the bug was inside.

Now we can put the coverage into the `test` script to have it each time:

```shell
npm pkg set scripts.test="node --test --experimental-test-coverage"
```

And if everything is green, just launch it !

```shell
npm test
```
