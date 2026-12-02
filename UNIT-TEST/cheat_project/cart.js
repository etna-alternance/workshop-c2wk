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

export const checkout = async (items, pay) => {
    const amount = total(items)

    if (amount === 0) {
        throw new Error('cart is empty')
    }

    await pay(amount)

    return { paid: amount }
}
