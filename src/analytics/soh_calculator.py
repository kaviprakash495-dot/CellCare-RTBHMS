def calculate_soh(current_capacity_ah, reference_capacity_ah):
    """
    Calculate battery State of Health (SOH).

    Both capacities must use the same measurement basis.
    """

    if reference_capacity_ah <= 0:
        raise ValueError("Reference capacity must be greater than zero.")

    if current_capacity_ah < 0:
        raise ValueError("Current capacity cannot be negative.")

    soh = (current_capacity_ah / reference_capacity_ah) * 100

    return round(soh, 2)


if __name__ == "__main__":
    current_capacity = 85
    reference_capacity = 100

    result = calculate_soh(current_capacity, reference_capacity)

    print(f"Battery SOH: {result}%")
