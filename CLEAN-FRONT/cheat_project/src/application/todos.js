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
