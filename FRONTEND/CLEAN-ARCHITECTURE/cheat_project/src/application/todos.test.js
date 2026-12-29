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
