// src/infrastructure/localStorageTodos.js
export const localStorageTodos = {
    getAll: () => JSON.parse(localStorage.getItem('todos') ?? '[]'),
    saveAll: (todos) => localStorage.setItem('todos', JSON.stringify(todos)),
}
