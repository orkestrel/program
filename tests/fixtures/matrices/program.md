# Program

How does a compiled `Program` instance transition across creation, execution, validation, and destruction?

## Reading

Each rule row checks every listed condition column under strong Kleene conjunction (blank imposes no check) and concludes its `to` state and `result` outcome. A row marked `holds` is true of the system today; a row marked `owed` names target behavior not yet delivered; a row marked `out` is explicitly retired.

## Axes

| column | part      | from                                                              |
| ------ | --------- | ----------------------------------------------------------------- |
| from   | condition | `PROGRAM_LIFECYCLE_STATES` before the event runs                  |
| event  | condition | `PROGRAM_LIFECYCLE_EVENTS` invoked on the constructor or instance |
| to     | outcome   | `PROGRAM_LIFECYCLE_STATES` after the event settles                |
| result | outcome   | Observed outcome of the constructor or method call                |

## Transitions

| id        | from      | event                          | to        | result   | why                                                                      | state | today |
| --------- | --------- | ------------------------------ | --------- | -------- | ------------------------------------------------------------------------ | ----- | ----- |
| program-1 | uncreated | create-valid                   | active    | compiled | A valid definition compiles and leaves the program ready to run.         | holds |       |
| program-2 | uncreated | create-invalid                 | uncreated | rejected | An invalid definition tears down allocated parts and throws.             | holds |       |
| program-3 | uncreated | execute \| validate \| destroy | uncreated | rejected | Operations cannot run before a program instance is constructed.          | holds |       |
| program-4 | active    | execute \| validate            | active    | returned | Executing or validating an active program returns without destroying it. | holds |       |
| program-5 | active    | create-valid \| create-invalid | active    | ignored  | Construction events do not apply to an already active instance.          | holds |       |
| program-6 | active    | destroy                        | destroyed | disposed | Destroying an active program tears down owned parts and emitter.         | holds |       |
| program-7 | destroyed | execute \| validate            | destroyed | thrown   | Destroyed programs reject execute and validate with DESTROYED.           | holds |       |
| program-8 | destroyed | destroy                        | destroyed | ignored  | Repeated destroy calls on a destroyed program are idempotent no-ops.     | holds |       |
| program-9 | destroyed | create-valid \| create-invalid | destroyed | ignored  | Construction events do not revive a destroyed program instance.          | holds |       |
