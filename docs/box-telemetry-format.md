# Decoding box telemetry

Each calculator usage event can carry a snapshot of the species in the player's `My Box`. The calculator takes one ID per species key in its in-memory box, skips names missing from the species table, and packs the resulting IDs into 12 bits each. To recover the species names, decode the bytes and use the same lookup table as the calculator that sent the event. [Snapshot code](../js/analytics/index.js#L49)

## Get the bytes and count

In PostgreSQL, `public.usage_events.box_data` is a `bytea` column containing the packed bytes, and `box_count` is the number of IDs. Read `title` with those fields to select the species table. If your database driver returns `bytea` as bytes, pass them directly to the decoder. For a text export, select hex and convert it with `bytes.fromhex(box_hex)`.

```sql
SELECT title, box_count, encode(box_data, 'hex') AS box_hex
FROM public.usage_events
WHERE box_count > 0
LIMIT 10;
```

If you're decoding the original JSON request, Base64-decode `box_data_b64` first and use the same request's `box_count`. The Base64 string wraps the packed bytes for JSON transport. [Request fields](../js/analytics/index.js#L112)

## Byte layout

IDs are zero-based lookup indices. The encoder accepts values from 0 through 2047 and uses a 12-bit field for each. It writes each ID least-significant bit first, starting at the low bit of the first byte. For two consecutive IDs `a` and `b`, the three bytes are as follows. [Encoder](../js/calc_ui/utility_functions.js#L105)

| Byte | Value |
| --- | --- |
| First | `a & 0xff` |
| Second | `(a >> 8) \| ((b & 0x0f) << 4)` |
| Third | `b >> 4` |

The byte length is `ceil(box_count * 12 / 8)`. For an odd count, the final ID occupies one byte and the low nibble of the next byte. The high nibble of that final byte is zero padding. A count of zero has an empty payload.

## Python decoder

```python
from base64 import b64decode


def decode_box_ids(payload: bytes, box_count: int) -> list[int]:
    if box_count < 0 or len(payload) != (box_count * 12 + 7) // 8:
        raise ValueError("box_count does not match the packed byte length")

    ids = []
    for index in range(box_count):
        byte_offset, bit_shift = divmod(index * 12, 8)
        word = int.from_bytes(payload[byte_offset:byte_offset + 2], "little")
        ids.append((word >> bit_shift) & 0xfff)
    return ids


# Three IDs exercise the shared byte and the final padding nibble.
expected = [0x123, 0x456, 0x789]
assert decode_box_ids(bytes.fromhex("23 61 45 89 07"), 3) == expected
assert decode_box_ids(b64decode("I2FFiQc="), 3) == expected
```

## Map IDs to species names

For a title containing the case-sensitive string `Imperium`, use `emImpMons`. For other titles, use the calculator's active `sav_pok_names` array. The loader can populate `sav_pok_names` from the selected game's data, so use the table from the calculator and game data revision that sent the snapshot. Resolve each ID as `species_table[id]`, preserving the table's original order and placeholders. [Title selection](../js/analytics/index.js#L49) · [Imperium table](../js/savereaders/save_constants/em_imp_constants.js) · [Species table loader](../js/initialize.js#L2476)

The existing JavaScript `unpack12BitInts` helper adds 1 to each decoded number. Subtract 1 from its output before indexing a species table. The Python decoder above already returns zero-based indices. [JavaScript unpacker](../js/calc_ui/utility_functions.js#L147)
