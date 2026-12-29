const prices = {
    FR: { normal: 5, express: 15 },
    other: { normal: 20, express: 40 },
}

export const shipping = (weight, country, express) => {
    if (!(weight > 0)) {
        return 0
    }

    const { normal, express: fast } = prices[country] ?? prices.other
    const price = express ? fast : normal

    return weight <= 20 ? price : price * 2
}
