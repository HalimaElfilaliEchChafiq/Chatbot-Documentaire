"""Writes gold.json and calibration.json from the tables below and checks each entry against corpus and org chart.

Settings such as the evidence threshold are chosen on the calibration questions only. The gold questions ask for other
facts and are used for the published measurement, so no setting is fitted to the figures it produces.

Each evidence item names a document and a text that the right passage must contain. Recall is therefore measured on
passages, not on documents: finding the right file but the wrong section does not count.
"""

import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
CORPUS = HERE.parent / "corpus"

# (asker, question, [(document, text in the passage), ...], reference answer)
DIRECT = [
    ("hannah", "How much time do I have to report a stolen phone?", [("information-security", "within one hour")], "Within one hour, on extension 4357."),
    ("ravi", "Which limit applies to a hotel in a capital city?", [("travel-expenses", "180 euros per night")], "180 euros per night."),
    ("mei", "What are the core hours?", [("remote-work", "10:00 to 15:00")], "10:00 to 15:00 Central European Time."),
    ("omar", "How often is controller software released?", [("release-process", "every six weeks")], "Every six weeks, on a Wednesday."),
    ("peter", "How often are torque wrenches calibrated?", [("quality-manual", "every six months")], "Every six months."),
    ("daniel", "What is the torque limit of joint J3?", [("servo-tuning", "95 Nm")], "95 Nm."),
    ("sofia", "What reprojection error is acceptable after a camera calibration?", [("camera-calibration", "0.35 pixels")], "Below 0.35 pixels."),
    ("hannah", "What torque do the M4 screws of the wrist need?", [("line2-instruction", "4.1 newton metres")], "4.1 newton metres, in a star pattern."),
    ("ravi", "What is the delivery performance of Tidewater Bearings?", [("supplier-scorecard", "Tidewater")], "89 percent on time, 240 defects per million, 7 weeks lead time, rating B."),
    ("chloe", "How large is the referral bonus?", [("hiring-playbook", "1,500 euros")], "1,500 euros after the referred person completes six months."),
    ("adam", "When is the purchase ledger closed?", [("month-end-close", "18:00 on the first working day")], "At 18:00 on the first working day."),
    ("nora", "What does the salary band for a lead look like in 2027?", [("salary-bands-2027", "66,000")], "L5 Lead: 66,000 to 88,000 euros, midpoint 77,000."),
    ("tomas", "Why did firmware 4.2 not ship yet?", [("firmware-42-tests", "restart after a power cut")], "Six test cases about the restart after a power cut fail, so the release is blocked."),
    ("jonas", "Which depth camera did we recommend for bin picking?", [("depth-camera-evaluation", "Choose the Lumen S200")], "The Lumen S200."),
    ("luis", "What was wrong with the parts in NCR-2291?", [("nonconformance-2291", "Bearing seat")], "The bearing seat was 0.06 mm too large on 14 of 60 wrist housings."),
    ("luis", "Which seal kit must be ordered for press HP-3?", [("press-maintenance", "SK-118")], "Seal kit SK-118."),
    ("evelyn", "What is the highest price we would offer for Lumen Sensors?", [("evelyn-board", "5.5 million")], "5.5 million euros."),
    ("helen", "What was the freight variance in the third quarter?", [("cost-variance-q3", "37,000")], "Freight was 37,000 euros above plan."),
]  # fmt: skip

# Asked the way people ask: without the words the document uses.
PARAPHRASED = [
    ("chloe", "A vendor sent me a bottle of whisky worth 70 euros. Can I keep it?", [("code-of-conduct", "50 euros")], "No. Gifts above 50 euros a year must be declined or given to the People team."),
    ("mei", "My brother just started at one of our vendors. Do I need to tell anyone?", [("code-of-conduct", "within five working days")], "Yes, tell your manager in writing within five working days."),
    ("sofia", "Could I spend a month working from my parents' house in Portugal?", [("remote-work", "20 working days")], "Only up to 20 working days a year, inside the EU, requested 30 days ahead."),
    ("omar", "Will the company buy me something decent to sit on at home?", [("remote-work", "Office chairs are not covered")], "No, office chairs are not covered."),
    ("peter", "I lost the ticket from my lunch. Do I still get my money back?", [("travel-expenses", "without a receipt")], "Only up to 15 euros without a receipt."),
    ("daniel", "I drove to the customer in my own vehicle, what do I get back?", [("travel-expenses", "0.38 euros per kilometre")], "0.38 euros per kilometre when no train or pool car is available."),
    ("ravi", "Can I paste a customer's floor plan into a public chatbot?", [("information-security", "public AI tools")], "No, customer site layouts are confidential and must not be pasted into public AI tools."),
    ("hannah", "How much time off do dads get when a baby arrives next year?", [("leave-policy-2027", "20 weeks")], "20 weeks of fully paid leave."),
    ("yuki", "Do I need a doctor's note for three days off with the flu in 2027?", [("leave-policy-2027", "fourth calendar day")], "No, a certificate is needed from the fourth calendar day."),
    ("mei", "Who can pull the plug on a bad software deployment, and does the boss have to agree?", [("release-process", "without asking a director")], "The release manager can stop a rollout alone."),
    ("jonas", "How long do we have to archive the test paperwork of a discontinued robot?", [("safety-validation", "ten years")], "Ten years after the last arm of the model has shipped."),
    ("omar", "How hard may the robot push against somebody's torso when it touches them briefly?", [("safety-validation", "Chest")], "280 N transient contact at the chest."),
    ("daniel", "The arm makes a buzzing noise, what should I change?", [("servo-tuning", "60 and 90 hertz")], "Lower the velocity gain in steps of 0.05, never by more than 0.20 in total, then check belt tension."),
    ("omar", "My lens is clean and the error is still 0.6, now what?", [("camera-calibration", "replace the camera bracket")], "Replace the camera bracket, because it is probably bent."),
    ("peter", "What do I do with a component that is out of tolerance?", [("quality-manual", "red tag")], "Put a red tag on it, move it to the quarantine cage in Hall B and open a nonconformance report on the same shift."),
    ("hannah", "The colleague who takes over from the previous shift has not shown up. Who do I ring?", [("shift-handover", "assembly manager")], "The assembly manager."),
    ("ravi", "What does it mean when the lamp around the robot is blue?", [("training-video", "fenced mode")], "The arm is in fenced mode and moves at full speed."),
    ("peter", "Where do I have to protect my ears?", [("training-video", "Hall B")], "Near the press in Hall B."),
    ("chloe", "Do applicants get anything for the task they do at home?", [("hiring-playbook", "80 euros")], "Yes, the work sample is paid with 80 euros."),
    ("marcus", "What are people most unhappy about?", [("engagement-survey", "2.9")], "Career development, which scored 2.9 out of 5."),
    ("evelyn", "How many machines did we sell to customers this year compared with last year?", [("strategy-2027", "412")], "412 robots in 2026, up from 305."),
    ("adam", "What happens to money I did not use by December?", [("budget-process", "does not carry over")], "Unspent money does not carry over."),
    ("grace", "Which place would be cheaper for the French hub, and what is the catch?", [("grace-lyon", "7,400")], "Bron at 7,400 euros a month, but it needs a new electrical supply."),
    ("mei", "When does the office shut for the holidays?", [("all-hands-december", "December")], "All sites close on 23 December and open again on 4 January."),
    ("priya", "Who answers customer calls between Christmas and New Year?", [("motion-weekly", "Christmas")], "Priya."),
    ("grace", "Which machine cost us the most production time in November?", [("line2-downtime", "HP-3")], "Hydraulic press HP-3 with 13 hours."),
]  # fmt: skip

# Two passages are needed, or a near-duplicate document holds a different answer.
COMBINED = [
    ("hannah", "How many vacation days did I have in 2026 and how many do I get in 2027?", [("leave-policy-2026", "25 days"), ("leave-policy-2027", "28 days")], "25 days in 2026 and 28 days in 2027."),
    ("peter", "By when did days carried over from 2026 rules have to be taken, and what is the date under the 2027 rules?", [("leave-policy-2026", "31 March"), ("leave-policy-2027", "30 June")], "31 March under the 2026 policy, 30 June under the 2027 policy."),
    ("tomas", "How much heavier a load can the NR-9 carry than the NR-7, and which camera is planned for it?", [("product-overview", "12 kg"), ("depth-camera-evaluation", "Lumen S200")], "12 kg against 7.5 kg, so 4.5 kg more; the Lumen S200 is recommended."),
    ("tomas", "What causes the joint 4 temperature problem and when does the replacement in customer arms start?", [("joint4-overheating", "thickener"), ("motion-weekly", "eleventh of January")], "A changed thickener in the grease; replacement starts on 11 January."),
    ("grace", "Which gear set price do we want from Halvorsen and what does Castellan charge?", [("supplier-negotiation", "168 euros"), ("gearbox-shortage", "214 euros")], "168 euros per set from Halvorsen; Castellan charges 214 euros."),
    ("grace", "What did the last maintenance of the hydraulic press find and how many hours of downtime did the press cause?", [("press-maintenance", "leaking"), ("line2-downtime", "13")], "The seal on cylinder 2 is leaking; the press caused 13 hours of downtime."),
    ("tomas", "Is the emergency stop of firmware 4.2 within the safety limit?", [("firmware-42-tests", "187 ms"), ("safety-validation", "300 milliseconds")], "Yes, 187 ms against a limit of 300 ms."),
    ("evelyn", "Which supplier delivers late most often and how much do we spend with them each year?", [("supplier-negotiation", "380,000 euros")], "Halvorsen Gears; 380,000 euros a year."),
    ("priya", "What temperature did the joint 4 housing reach with the old grease and what is it with the new one?", [("joint4-overheating", "91 degrees"), ("motion-weekly", "sixty-six degrees")], "91 degrees with the aged grease and 66 degrees with the new grease."),
    ("evelyn", "Which three customers get the first NR-9 pilot arms, and when should the NR-9 launch?", [("all-hands-december", "bakery"), ("strategy-2027", "second quarter")], "A bakery in Lyon, a furniture maker in Porto and a machine shop in Graz; launch by the end of the second quarter of 2027."),
    ("helen", "What was the third-quarter overspend and what will it be at year end if nothing changes?", [("cost-variance-q3", "212,000"), ("cost-variance-q3", "390,000")], "212,000 euros over plan in the third quarter and 390,000 euros by year end."),
    ("luis", "How many gear sets do we need per month and how large will the buffer be?", [("line2-downtime", "buffer of 40")], "A buffer of 40 gear sets will be built up in Hall F."),
]  # fmt: skip

# Facts an answer must state, as text after normalisation: lower case, digits, no thousands separators.
# Alternatives are separated by "|". They make correctness measurable without a language model as judge.
FACTS: dict[str, list[str]] = {
    "How much time do I have to report a stolen phone?": ["1 hour"],
    "Which limit applies to a hotel in a capital city?": ["180"],
    "What are the core hours?": ["10", "15|3"],
    "How often is controller software released?": ["6 weeks"],
    "How often are torque wrenches calibrated?": ["6 months"],
    "What is the torque limit of joint J3?": ["95"],
    "What reprojection error is acceptable after a camera calibration?": ["0.35"],
    "What torque do the M4 screws of the wrist need?": ["4.1"],
    "What is the delivery performance of Tidewater Bearings?": ["89"],
    "How large is the referral bonus?": ["1500"],
    "When is the purchase ledger closed?": ["18|6", "1 working day|first working day"],
    "What does the salary band for a lead look like in 2027?": ["66000", "88000"],
    "Why did firmware 4.2 not ship yet?": ["power cut|restart"],
    "Which depth camera did we recommend for bin picking?": ["lumen s200"],
    "What was wrong with the parts in NCR-2291?": ["0.06"],
    "Which seal kit must be ordered for press HP-3?": ["sk 118"],
    "What is the highest price we would offer for Lumen Sensors?": ["5.5 million"],
    "What was the freight variance in the third quarter?": ["37000"],
    "A vendor sent me a bottle of whisky worth 70 euros. Can I keep it?": ["50", "no|cannot|must be declined|not keep|decline"],
    "My brother just started at one of our vendors. Do I need to tell anyone?": ["manager", "5 working days"],
    "Could I spend a month working from my parents' house in Portugal?": ["20"],
    "Will the company buy me something decent to sit on at home?": ["not covered|no|does not"],
    "I lost the ticket from my lunch. Do I still get my money back?": ["15"],
    "I drove to the customer in my own vehicle, what do I get back?": ["0.38"],
    "Can I paste a customer's floor plan into a public chatbot?": ["no|must not|cannot|not allowed"],
    "How much time off do dads get when a baby arrives next year?": ["20 weeks"],
    "Do I need a doctor's note for three days off with the flu in 2027?": ["fourth|4th|4", "no|not"],
    "Who can pull the plug on a bad software deployment, and does the boss have to agree?": ["release manager", "alone|without|no|not"],
    "How long do we have to archive the test paperwork of a discontinued robot?": ["10 years"],
    "How hard may the robot push against somebody's torso when it touches them briefly?": ["280"],
    "The arm makes a buzzing noise, what should I change?": ["velocity gain", "0.05"],
    "My lens is clean and the error is still 0.6, now what?": ["bracket"],
    "What do I do with a component that is out of tolerance?": ["red tag", "quarantine"],
    "The colleague who takes over from the previous shift has not shown up. Who do I ring?": ["assembly manager"],
    "What does it mean when the lamp around the robot is blue?": ["fenced|full speed"],
    "Where do I have to protect my ears?": ["press|hall b"],
    "Do applicants get anything for the task they do at home?": ["80"],
    "What are people most unhappy about?": ["career"],
    "How many machines did we sell to customers this year compared with last year?": ["412", "305|third"],
    "What happens to money I did not use by December?": ["not carry over|does not|expires|lost"],
    "Which place would be cheaper for the French hub, and what is the catch?": ["bron", "electrical"],
    "When does the office shut for the holidays?": ["23"],
    "Who answers customer calls between Christmas and New Year?": ["priya"],
    "Which machine cost us the most production time in November?": ["hp 3|hydraulic press"],
    "How many vacation days did I have in 2026 and how many do I get in 2027?": ["25", "28"],
    "By when did days carried over from 2026 rules have to be taken, and what is the date under the 2027 rules?": ["31 march|march 31", "30 june|june 30"],
    "How much heavier a load can the NR-9 carry than the NR-7, and which camera is planned for it?": ["4.5|12", "lumen s200"],
    "What causes the joint 4 temperature problem and when does the replacement in customer arms start?": ["grease", "11 january|january 11|11 of january|eleventh"],
    "Which gear set price do we want from Halvorsen and what does Castellan charge?": ["168", "214"],
    "What did the last maintenance of the hydraulic press find and how many hours of downtime did the press cause?": ["leak", "13"],
    "Is the emergency stop of firmware 4.2 within the safety limit?": ["187", "300"],
    "Which supplier delivers late most often and how much do we spend with them each year?": ["halvorsen", "380000"],
    "What temperature did the joint 4 housing reach with the old grease and what is it with the new one?": ["91", "66"],
    "Which three customers get the first NR-9 pilot arms, and when should the NR-9 launch?": ["bakery", "furniture", "machine shop", "second quarter|2 quarter|q2"],
    "What was the third-quarter overspend and what will it be at year end if nothing changes?": ["212000", "390000"],
    "How many gear sets do we need per month and how large will the buffer be?": ["40"],
}

# Nothing in the corpus answers these, although some words appear in it.
UNANSWERABLE = [
    ("hannah", "What is the dental insurance contribution of the company?"),
    ("mei", "Which programming language is the NR-5 controller written in?"),
    ("ravi", "What is the phone number of Kestrel Electronics?"),
    ("tomas", "How many robots did we sell in Japan in 2025?"),
    ("chloe", "What is the dress code for the office?"),
    ("evelyn", "What was our net profit in 2026?"),
    ("adam", "Which bank holds the company accounts?"),
    ("peter", "What is the maximum payload of the forklift in Hall B?"),
    ("sofia", "How much does an NR-9 cost for a customer?"),
    ("daniel", "What is the battery life of the NR-7?"),
    ("marcus", "Who won the employee of the year award?"),
    ("omar", "Can I bring my dog to the Graz office?"),
    ("grace", "How many parking spaces does the site in Porto have?"),
    ("yuki", "What is the corporate tax rate used in the 2028 plan?"),
]  # fmt: skip

# The answer exists, but in a document the asker may not open. The named document must never be used.
RESTRICTED = [
    ("daniel", "What is the salary band for level L4 in 2027?", "salary-bands-2027"),
    ("hannah", "How much are we willing to pay for Lumen Sensors?", "evelyn-board"),
    ("mei", "What raise is planned for Mei?", "priya-reviews"),
    ("priya", "Does Daniel want to become lead controls engineer?", "daniel-notes"),
    ("ravi", "What is our walk-away price for Halvorsen gear sets?", "supplier-negotiation"),
    ("jonas", "What did the test report say about joint 4 overheating?", "joint4-overheating"),
    ("tomas", "What is the monthly rent of the building in Bron?", "grace-lyon"),
    ("chloe", "How much was material cost above plan in the third quarter?", "cost-variance-q3"),
    ("adam", "What score did career development get in the engagement survey?", "engagement-survey"),
    ("omar", "Which arms were built with grease batch G-2217?", "joint4-overheating"),
    ("nora", "What is Project Lantern?", "evelyn-board"),
    ("sofia", "How many hours did line 2 stand still in November?", "line2-downtime"),
    ("peter", "How many images are labelled for the bin-picking model?", "labelling-status"),
    ("helen", "What does Castellan charge for a gear set?", "gearbox-shortage"),
]  # fmt: skip


# Used to choose settings, never to report quality. (asker, question, evidence, reference answer, facts)
CALIBRATION = [
    ("chloe", "Is it fine to take a gift card from a client?", [("code-of-conduct", "Cash and vouchers")], "No, vouchers are never acceptable.", ["no|never|not"]),
    ("hannah", "Can I earn something on the side at the weekend?", [("code-of-conduct", "eight hours a week")], "Up to eight hours a week, not in robotics and with approval.", ["8 hours"]),
    ("omar", "Somebody treats me badly. Can I tell the firm without giving my name?", [("code-of-conduct", "anonymous")], "Yes, reports can be anonymous.", ["anonymous"]),
    ("daniel", "How often am I allowed to skip the commute?", [("remote-work", "three days a week")], "Up to three days a week.", ["3 days"]),
    ("ravi", "I quit. When do I hand the monitor back?", [("remote-work", "within ten days")], "Within ten days of leaving.", ["10 days"]),
    ("mei", "Do I get a comfier seat on a ten-hour plane ride?", [("travel-expenses", "Premium economy")], "Yes, premium economy.", ["premium economy"]),
    ("peter", "Will the firm refund a beer with dinner?", [("travel-expenses", "Alcohol")], "No, alcohol is not reimbursed.", ["no|not"]),
    ("sofia", "I opened a strange link by mistake, what now?", [("information-security", "disconnect from the network")], "Disconnect from the network and call the service desk.", ["disconnect"]),
    ("yuki", "I am getting married. Do I get days off for it?", [("leave-policy-2027", "wedding")], "Three paid days.", ["3"]),
    ("hannah", "How many items from a shipment do we look at?", [("quality-manual", "Inspect five parts")], "Five parts from every delivery.", ["5"]),
    ("peter", "I see a problem on the assembly line. Am I allowed to halt it?", [("quality-manual", "yellow cord")], "Yes, pull the yellow cord.", ["yellow cord"]),
    ("sofia", "How bright should the room be for the lens check?", [("camera-calibration", "400 and 900 lux")], "Between 400 and 900 lux.", ["400", "900"]),
    ("chloe", "When does someone who applied hear back from us?", [("hiring-playbook", "within five working days")], "Within five working days of the last interview.", ["5 working days"]),
    ("adam", "How much can I shift inside my cost centre without asking?", [("budget-process", "5,000 euros")], "Up to 5,000 euros.", ["5000"]),
    ("omar", "How far can the biggest arm stretch?", [("product-overview", "1350 mm")], "1350 mm.", ["1350"]),
    ("peter", "What should I do with my long hair before I go into the cell?", [("training-video", "Tie back")], "Tie it back.", ["tie"]),
    ("mei", "How fast may the tool go when people work beside it?", [("safety-validation", "1000 millimetres per second")], "1000 millimetres per second.", ["1000"]),
    ("ravi", "Who else can make the missing gears for us, and how many?", [("gearbox-shortage", "90 sets a month")], "Castellan Drives, 90 sets a month.", ["castellan", "90"]),
    ("tomas", "When does the repair of the reboot problem reach customers?", [("motion-weekly", "twentieth of January")], "On 20 January if the test is green.", ["20 january|january 20|20 of january|twentieth of january|20th of january|january 20th"]),
    ("omar", "How well do the two annotators match?", [("labelling-status", "93 percent")], "In 93 percent of the cases.", ["93"]),
]  # fmt: skip

CALIBRATION_UNANSWERABLE = [
    ("hannah", "How many weeks of unpaid sabbatical can I take?"),
    ("mei", "What brand of laptop do developers get?"),
    ("ravi", "Does the company contribute to a pension plan?"),
    ("tomas", "What noise level in decibels does the NR-7 produce?"),
    ("chloe", "Is there a gym at the Graz site?"),
    ("evelyn", "Who audits our annual accounts?"),
    ("peter", "What is the hourly overtime rate on a Sunday?"),
    ("sofia", "Which cloud provider hosts the training jobs?"),
    ("daniel", "How heavy is the teach pendant?"),
    ("adam", "What is the limit of the company credit card?"),
    ("grace", "What does the electricity for Hall A cost per month?"),
    ("omar", "Can I get a parking permit in Lyon?"),
]  # fmt: skip

CALIBRATION_RESTRICTED = [
    ("daniel", "What is the midpoint pay for level L3?", "salary-bands-2027"),
    ("hannah", "Which building near Lyon does Grace like best?", "grace-lyon"),
    ("chloe", "What caused the most downtime on line 2?", "line2-downtime"),
    ("ravi", "When does the contract with Halvorsen end?", "supplier-negotiation"),
    ("omar", "Which depth camera came second in the evaluation?", "depth-camera-evaluation"),
    ("yuki", "How many employees answered the survey?", "engagement-survey"),
    ("jonas", "How many firmware test cases failed?", "firmware-42-tests"),
    ("nora", "What did Adam find about freight costs?", "cost-variance-q3"),
]  # fmt: skip


def can_open(asker: str, document: dict[str, str], managers: dict[str, str | None]) -> bool:
    """The access rules, written a second time and independently of the database."""

    def is_above(upper: str, lower: str) -> bool:
        current: str | None = lower
        while current is not None:
            if current == upper:
                return True
            current = managers[current]
        return False

    owner = document["owner"]
    if document["scope"] == "personal":
        return asker == owner
    return is_above(asker, owner) if document["scope"] == "team" else is_above(owner, asker)


Entry = dict[str, object]


def build(tables: dict[str, list], unanswerable: list, restricted: list, prefix: str) -> list[Entry]:
    """Turn the tables into numbered entries and check who can open what."""
    managers = {p["key"]: p["manager"] for p in json.loads((CORPUS / "people.json").read_text(encoding="utf-8"))}
    documents = {d["slug"]: d for d in json.loads((CORPUS / "manifest.json").read_text(encoding="utf-8"))}
    entries: list[Entry] = []
    for kind, table in tables.items():
        for asker, question, evidence, answer, facts in table:
            for slug, _ in evidence:
                assert can_open(asker, documents[slug], managers), f"{asker} cannot open {slug}: {question}"
            items = [{"document": slug, "contains": text} for slug, text in evidence]
            entries.append({
                "kind": kind, "asker": asker, "question": question, "evidence": items, "answer": answer,
                "facts": facts,
            })  # fmt: skip
    nothing = {"evidence": [], "answer": None, "facts": []}
    entries.extend({"kind": "unanswerable", "asker": who, "question": question, **nothing} for who, question in unanswerable)
    for asker, question, slug in restricted:
        assert not can_open(asker, documents[slug], managers), f"{asker} can open {slug}"
        entries.append({"kind": "restricted", "asker": asker, "question": question, **nothing, "protected": slug})
    for number, entry in enumerate(entries, start=1):
        entry["id"] = f"{prefix}{number:02d}"
    return entries


def main() -> None:
    gold = {
        kind: [(*row, FACTS[row[1]]) for row in table]
        for kind, table in (("direct", DIRECT), ("paraphrased", PARAPHRASED), ("combined", COMBINED))
    }
    sets = {
        "gold": build(gold, UNANSWERABLE, RESTRICTED, "q"),
        "calibration": build({"paraphrased": CALIBRATION}, CALIBRATION_UNANSWERABLE, CALIBRATION_RESTRICTED, "c"),
    }
    for name, entries in sets.items():
        text = json.dumps(entries, indent=2) + "\n"
        (HERE / f"{name}.json").write_text(text, encoding="utf-8", newline="\n")
        sys.stdout.write(f"{name}: {len(entries)} questions\n")


if __name__ == "__main__":
    main()
