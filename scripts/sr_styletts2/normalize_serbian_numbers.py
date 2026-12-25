"""Verbalize numeric expressions in Latin-script Serbian, preserving punctuation."""

import argparse
from datetime import date
from ipaddress import ip_address
import re
import sys

from num2words import num2words


MONTHS = "januara februara marta aprila maja juna jula avgusta septembra oktobra novembra decembra".split()
MONTH_NAMES = "januar februar mart april maj jun jul avgust septembar oktobar novembar decembar".split()
ORDINALS = (
    "nulti prvi drugi treći četvrti peti šesti sedmi osmi deveti deseti "
    "jedanaesti dvanaesti trinaesti četrnaesti petnaesti šesnaesti sedamnaesti osamnaesti devetnaesti"
).split()
NUMBER = r"(?:[1-9][0-9]{0,2}(?:[.\u00a0\u202f][0-9]{3})+|[0-9]+)(?:,[0-9]+|\.[0-9]+)?"
CURRENCIES = r"€|\$|£|EUR\b|RSD\b|USD\b|GBP\b"
CURRENCY_NAMES = {
    "€": ("evro", "evra", "evra"),
    "rsd": ("dinar", "dinara", "dinara"),
    "$": ("dolar", "dolara", "dolara"),
    "£": ("funta", "funte", "funti"),
}


def cardinal(value, feminine=False):
    return num2words(value, lang="sr", feminine=feminine).replace("četristo", "četiristo")


def digits(value):
    return " ".join(cardinal(int(c)) for c in value)


def ordinal(value, ending="i"):
    if value < 20:
        prefix, last = "", ORDINALS[value]
    elif value % 100:
        remainder = value % 100
        part = remainder if remainder < 20 or remainder % 10 == 0 else remainder % 10
        prefix = cardinal(value - part) if value != part else ""
        last = ORDINALS[part] if part < 20 else cardinal(part) + "i"
    elif value % 1000:
        part = value % 1000
        prefix = cardinal(value - part) if value != part else ""
        last = {100: "stoti", 200: "dvestoti", 300: "tristoti"}.get(part, cardinal(part) + "ti")
    elif value < 10_000:
        thousands = value // 1000
        prefix = ""
        last = ("" if thousands == 1 else cardinal(thousands, feminine=True)) + "hiljaditi"
    else:
        return cardinal(value)
    if prefix.startswith("jedna hiljada"):
        prefix = "hiljadu" + prefix[len("jedna hiljada"):]
    if last == "treći":
        ending = {"og": "eg", "om": "em", "o": "e"}.get(ending, ending)
    return " ".join(filter(None, (prefix, last[:-1] + ending)))


def number_parts(value):
    integer, separator, fraction = value.partition(",")
    integer = re.sub(r"(?<=[0-9])[.\u00a0\u202f](?=[0-9]{3}(?:[.\u00a0\u202f]|$))", "", integer)
    if not separator:
        integer, separator, fraction = integer.partition(".")
    return integer, fraction


def number(value, feminine=False):
    integer, fraction = number_parts(value)
    spell_digits = len(integer) > 32 or (len(integer) > 1 and integer.startswith("0"))
    whole = digits(integer) if spell_digits else cardinal(int(integer), feminine)
    return f"{whole} zarez {digits(fraction)}" if fraction else whole


def spoken_date(original, year, month, day):
    try:
        date(year, month, day)
    except ValueError:
        return original
    return f"{ordinal(day, 'og')} {MONTHS[month - 1]} {ordinal(year, 'e')}"


def short_date(match):
    day, month = int(match[1]), int(match[2])
    try:
        date(2000, month, day)
    except ValueError:
        return match[0]
    return f"{ordinal(day, 'og')} {MONTHS[month - 1]}{'.' if match.end() == len(match.string) else ''}"


def money(value, currency):
    currency = {"eur": "€", "usd": "$", "gbp": "£"}.get(currency.lower(), currency.lower())
    negative = value.startswith("-")
    positive = value.startswith("+")
    value = value.lstrip("+-")
    whole, fraction = number_parts(value)
    amount = int(whole[-2:])
    ending = 0 if amount % 10 == 1 and amount % 100 != 11 else (
        1 if 2 <= amount % 10 <= 4 and not 12 <= amount % 100 <= 14 else 2
    )
    sign = "minus " if negative else "plus " if positive else ""
    return f"{sign}{number(value, currency == '£')} {CURRENCY_NAMES[currency][2 if fraction else ending]}"


def address(match):
    original = match[0]
    try:
        ip = ip_address(original)
    except ValueError:
        return original
    if ip.version == 4:
        return " tačka ".join(cardinal(int(part)) for part in original.split("."))
    names = dict(zip("abcdef", ("a", "be", "ce", "de", "e", "ef")))
    return " ".join(
        "dve tačke" if part == "::" else "dvotačka" if part == ":"
        else cardinal(int(part)) if part.isdigit() else names[part.lower()]
        for part in re.findall(r"::|[0-9a-fA-F:]", original)
    )


def phone(value):
    sign = "plus " if value.startswith("+") else ""
    return sign + digits(re.sub(r"[^0-9]", "", value))


def normalize_numbers(text):
    """Normalize dates, currencies, IPs, phones and remaining numbers in precedence order."""
    text = re.sub(r"(?<![\w:])(?:[0-9a-fA-F]{0,4}:){2,}[0-9a-fA-F]{0,4}(?![\w:])", address, text)
    text = re.sub(r"(?<![\w.])(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?!\w|\.[0-9])", address, text)
    text = re.sub(r"(?<!\w)([0-9]{4})-([0-9]{2})-([0-9]{2})(?!\w)",
                  lambda m: spoken_date(m[0], *map(int, m.groups())), text)
    text = re.sub(r"(?<![\w.])([0-9]{1,2})([./])\s*([0-9]{1,2})\2\s*([0-9]{4})(?!\w|\.[0-9])",
                  lambda m: spoken_date(m[0], int(m[4]), int(m[3]), int(m[1])), text)
    text = re.sub(r"(?<![\w.])([0-9]{1,2})\.[ \t]*([0-9]{1,2})\.(?![0-9]|[ \t]+[0-9])",
                  short_date, text)
    text = re.sub(r"\b([0-9]{1,2})\.(?=\s+(?:" + "|".join(MONTHS) + r")\b)",
                  lambda m: ordinal(int(m[1]), "og"), text, flags=re.I)
    text = re.sub(r"\b([0-9]{1,2})\.(?=\s+(?:" + "|".join(MONTH_NAMES) + r")\b)",
                  lambda m: ordinal(int(m[1])), text, flags=re.I)
    text = re.sub(r"\b([0-9]{4})\.?([ \t]+)(godine|godini|godinu)\b",
                  lambda m: ordinal(int(m[1]), {"godine": "e", "godini": "oj", "godinu": "u"}[m[3].lower()]) + m[2] + m[3],
                  text, flags=re.I)
    text = re.sub(rf"(?<!\w)([+-]?{NUMBER})\s*({CURRENCIES})",
                  lambda m: money(m[1], m[2]), text, flags=re.I)
    text = re.sub(rf"([+-]?)({CURRENCIES})\s*([+-]?{NUMBER})(?!\w)",
                  lambda m: money(m[1] + m[3] if not m[3].startswith(("+", "-")) else m[3], m[2]), text, flags=re.I)

    phone_body = r"(?:\+[0-9]{1,3}[ .-]?|\(?0[0-9]{1,3}\)?[ /.-])[0-9](?:[ .-]?[0-9]){5,11}"
    text = re.sub(rf"(?<![\w+]){phone_body}(?![\w-]|[ ./-][0-9])", lambda m: phone(m[0]), text)
    text = re.sub(r"(\b(?:tel\.?|telefon|mobilni|faks|fax)\s*:?\s*)(\+?[0-9](?:[ .-]?[0-9]){5,14})(?!\w)",
                  lambda m: m[1] + phone(m[2]), text, flags=re.I)
    text = re.sub(r"(?<!\w)([0-9]{4})\.(?=\s+je\s+bila\b)",
                  lambda m: ordinal(int(m[1]), "a"), text, flags=re.I)
    text = re.sub(r"(?<!\w)([0-9]{1,4})\.(?=\s+(?:dan|član|stav|red|razred|vek)\b)",
                  lambda m: ordinal(int(m[1])), text, flags=re.I)
    text = re.sub(r"(?<!\w)([0-9]{1,4})\.(?=\s+mesto\b)",
                  lambda m: ordinal(int(m[1]), "o"), text, flags=re.I)
    text = re.sub(rf"(?<!\w)([+-]?{NUMBER})\s*%", lambda m: signed_number(m[1]) + " procenata", text)
    return re.sub(rf"(?<![\w+])([+-]?{NUMBER})(?!\w)", lambda m: signed_number(m[1]), text)


def signed_number(value):
    sign = {"-": "minus ", "+": "plus "}.get(value[0], "")
    return sign + number(value.lstrip("+-"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("text", nargs="?", help="Latin-script Serbian text. Defaults to stdin.")
    options = parser.parse_args()
    print(normalize_numbers(options.text if options.text is not None else sys.stdin.read()), end="\n")
