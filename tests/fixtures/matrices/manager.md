# Manager

How does a `ProgramManager` instance transition as programs are added, removed, drained, and destroyed?

## Reading

Each rule row checks every listed condition column under strong Kleene conjunction (blank imposes no check) and concludes its `to` state and `outcome` value. A row marked `holds` is true of the system today; a row marked `owed` names target behavior not yet delivered; a row marked `out` is explicitly retired.

## Axes

| column    | part      | from                                                       |
| --------- | --------- | ---------------------------------------------------------- |
| from      | condition | `MANAGER_LIFECYCLE_STATES` before the event runs           |
| event     | condition | `MANAGER_LIFECYCLE_EVENTS` invoked on the manager          |
| remaining | condition | Remaining count guard (`zero` or `positive`) after removal |
| to        | outcome   | `MANAGER_LIFECYCLE_STATES` after the event settles         |
| outcome   | outcome   | Observed result of the manager operation                   |

## Transitions

| id         | from      | event                                   | remaining | to        | outcome  | why                                                                      | state | today |
| ---------- | --------- | --------------------------------------- | --------- | --------- | -------- | ------------------------------------------------------------------------ | ----- | ----- |
| manager-1  | empty     | add-new                                 |           | populated | added    | Adding a fresh program to an empty manager populates the collection.     | holds |       |
| manager-2  | empty     | add-duplicate                           |           | empty     | kept     | An empty collection holds no id to collide with on duplicate check.      | holds |       |
| manager-3  | empty     | remove-hit \| remove-miss               |           | empty     | missed   | Removal by id finds nothing in an empty manager and returns false.       | holds |       |
| manager-4  | empty     | remove-all                              |           | empty     | drained  | Draining an empty manager succeeds as a no-op and stays empty.           | holds |       |
| manager-5  | empty     | destroy                                 |           | destroyed | disposed | Destroying an empty manager tears down owned dependencies and emitter.   | holds |       |
| manager-6  | populated | add-new                                 |           | populated | added    | Adding a distinct program appends it and keeps the manager populated.    | holds |       |
| manager-7  | populated | add-duplicate                           |           | populated | rejected | Adding an existing program id throws DUPLICATE without mutating state.   | holds |       |
| manager-8  | populated | remove-hit                              | zero      | empty     | removed  | Removing the final program returns true and empties the manager.         | holds |       |
| manager-9  | populated | remove-hit                              | positive  | populated | removed  | Removing one of several programs returns true and keeps remaining ones.  | holds |       |
| manager-10 | populated | remove-miss                             |           | populated | missed   | Removing an absent id returns false and leaves existing programs intact. | holds |       |
| manager-11 | populated | remove-all                              |           | empty     | drained  | Bare remove destroys all compiled programs and empties the manager.      | holds |       |
| manager-12 | populated | destroy                                 |           | destroyed | disposed | Destroying a populated manager drains programs and enters destroyed.     | holds |       |
| manager-13 | destroyed | add-new \| add-duplicate                |           | destroyed | rejected | Calling add after destroy throws DESTROYED without modifying state.      | holds |       |
| manager-14 | destroyed | remove-hit \| remove-miss \| remove-all |           | destroyed | rejected | Calling remove after destroy throws DESTROYED without modifying state.   | holds |       |
| manager-15 | destroyed | destroy                                 |           | destroyed | ignored  | Repeated destroy calls on a destroyed manager are idempotent no-ops.     | holds |       |
