// users.js
// Fake data shared by the gRPC server and the REST one: no database, the
// same user is always built from its id.
export function makeUser(id) {
    return {
        id,
        name: `User number ${id}`,
        email: `user${id}@etna.example`,
        age: 18 + (id % 50),
        active: id % 2 === 0
    }
}

export function makeUsers(count) {
    return Array.from({ length: count }, (_, i) => makeUser(i + 1))
}
