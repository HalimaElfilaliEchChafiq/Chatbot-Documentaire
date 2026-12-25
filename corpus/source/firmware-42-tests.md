# Result
Firmware 4.2 passed 318 of 324 test cases on the test wall. The six failures all concern the restart after a power cut. The release is blocked until they are fixed.
# Timing
| Function | Firmware 4.1 | Firmware 4.2 | Limit |
|---|---|---|---|
| Control loop | 0.92 ms | 0.71 ms | 1.00 ms |
| Emergency stop reaction | 212 ms | 187 ms | 300 ms |
| Start-up time | 38 s | 24 s | 45 s |
# Open Defects
After a power cut of less than two seconds, joint 6 loses its reference position. The workaround is to run the homing program. A fix is planned for 12 January 2027.
# Next Step
Repeat the full run after the fix. Reserve the test wall for nine hours.
