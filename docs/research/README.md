# Algorithm simulations

These scripts were used to choose the night-duty algorithm before the app was built. They are kept as background for the [product requirements](../product/prd.md) and are not part of the app.

| Script | Question it answered |
|---|---|
| `simulasi_v2_0.py` | How evenly are turns, shifts, and pairs spread over a year? |
| `simulasi_v2_1.py` | Which order treats new students and returning students better: fewest duties first, or longest wait first? Longest wait first was chosen |

They need only Python 3:

```sh
python simulasi_v2_1.py
```

The current algorithm is in [`packages/scheduler`](../../packages/scheduler), and its fairness limits are checked by the tests there.
