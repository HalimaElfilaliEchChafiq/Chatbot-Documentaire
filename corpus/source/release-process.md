# Release Calendar
Controller software is released every six weeks on a Wednesday. The code freeze is seven days before the release. Only fixes approved by the release manager enter the branch after the freeze.
# Before the Release
Every release needs a green regression run on all three arm models, a signed safety checklist and release notes reviewed by the documentation team. The regression run takes about nine hours on the test wall.
# Rollout
The first two days cover internal robots only. Then the update goes to ten percent of customer robots for five days. The full rollout starts when fewer than 0.2 percent of the updated robots have reported an error.
# Rolling Back
The release manager can stop a rollout alone, without asking a director. Robots return to the earlier software within 15 minutes of the stop signal. Write an incident report within two working days.
