# Tracer bullets

A tracer bullet is one thin slice that goes through every layer the feature
needs, end to end, with one test. Each slice teaches you something that
shapes the next one.

## Vertical, not horizontal

Horizontal slicing writes all tests first, then all code. It tests imagined
behaviour and locks in structure too early.

Vertical slicing does one test, one implementation, then repeats:

```text
Slice 1: POST /todos with a title returns 201 and the item   (route + store + response)
Slice 2: POST /todos without a title returns 400             (validation)
Slice 3: GET /todos lists the created item                   (read path)
Slice 4: titles over 200 characters are rejected             (edge case)
```

## Pick the seam

A seam is a public boundary where you can observe behaviour:

| Seam | Catches | Misses |
| --- | --- | --- |
| Function export | Logic, edge cases | Wiring, I/O |
| HTTP endpoint | Wiring, validation, status codes | Browser behaviour |
| CLI with fixture input | Parsing, output format | Interactive prompts |
| Browser test | Real user flow | Fine-grained logic, speed |

Prefer the lowest seam that still shows the behaviour the user cares about.
Add a higher seam only for critical flows.

## Warning signs

- A test breaks during a refactor that did not change behaviour: it is
  coupled to the implementation.
- A test mocks an internal collaborator: test through the seam instead.
- A test passes before the code exists: there was no RED.
- The expected value is computed the same way as the code: the test cannot
  disagree with the code.
