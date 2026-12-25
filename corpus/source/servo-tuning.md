# Before Tuning
Warm the arm up for 20 minutes with the standard motion program. Fit the 5 kilogram reference load. Save the current parameters so that they can be restored.
# Gain Settings
| Joint | Position gain | Velocity gain | Torque limit |
|---|---|---|---|
| J1 Base | 45 | 0.80 | 180 Nm |
| J2 Shoulder | 42 | 0.85 | 180 Nm |
| J3 Elbow | 48 | 0.70 | 95 Nm |
| J4 Wrist 1 | 60 | 0.35 | 34 Nm |
| J5 Wrist 2 | 60 | 0.35 | 34 Nm |
| J6 Wrist 3 | 65 | 0.30 | 28 Nm |
# Removing Vibration
If the arm hums between 60 and 90 hertz, lower the velocity gain in steps of 0.05 until the noise stops. Never lower it by more than 0.20 in total. If the vibration remains, check the belt tension before you change anything else.
# Acceptance
The settling time must stay under 120 milliseconds and the overshoot under 0.1 millimetres. Store the report in the arm's service file.
