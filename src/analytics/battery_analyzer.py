def analyze_battery_condition(
    voltage_v,
    current_a,
    temperature_c,
    soc_percentage
):
    warnings = []

    if temperature_c is not None and temperature_c > 45:
        warnings.append("High battery temperature")

    if temperature_c is not None and temperature_c < 0:
        warnings.append("Low battery temperature")

    if soc_percentage is not None:
        if not 0 <= soc_percentage <= 100:
            warnings.append("Invalid SOC value")
        elif soc_percentage < 10:
            warnings.append("Low battery charge")

    if voltage_v is not None and voltage_v <= 0:
        warnings.append("Invalid voltage")

    if current_a is not None:
        if abs(current_a) > 500:
            warnings.append("Unusually high current")

    status = "WARNING" if warnings else "NORMAL"

    return {
        "status": status,
        "warnings": warnings
    }
