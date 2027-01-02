import assert from "node:assert/strict";
import { mkdtempSync, rmSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createReminder, listReminders, notifyNextReminder, openReminders, parseReminder } from "./local-reminders.js";

test("parses the requested Brazilian Portuguese date and time without an AI provider", () => {
    const now = new Date(2026, 11, 23, 10);
    assert.deepEqual(parseReminder("Me lembra amanhã às 9h de pagar a internet.", now), {
        title: "pagar a internet", dueAt: new Date(2026, 11, 24, 9).getTime()
    });
    assert.equal(parseReminder("Lembre-me hoje às 14:30 de ligar", now)?.dueAt, new Date(2026, 11, 23, 14, 30).getTime());
    assert.equal(parseReminder("Me lembra hoje às 9h de ligar", now), null);
    assert.equal(parseReminder("Me lembra amanhã às 24h de ligar", now), null);
    assert.equal(parseReminder("Me lembra amanhã às 9h70 de ligar", now), null);
});

test("reopens overdue reminders and retries a failed notice without repeating a completed delivery", async t => {
    const directory = mkdtempSync(join(tmpdir(), "personal-ai-reminders-"));
    const filename = join(directory, "reminders.sqlite");
    let db = openReminders(filename);
    t.after(() => {
        db.close();
        rmSync(filename, { force: true });
        rmdirSync(directory);
    });
    const creation = new Date(2026, 11, 23, 10);
    const reminder = createReminder(db, "Me lembra amanhã às 9h de pagar a internet", creation);
    db.close();
    db = openReminders(filename);
    const notices = [];
    const notify = async entry => { notices.push(entry.id); };
    assert.equal(await notifyNextReminder(db, notify, reminder.dueAt - 1), false);
    await assert.rejects(notifyNextReminder(db, async () => { throw new Error("notification unavailable"); }, reminder.dueAt));
    assert.equal(listReminders(db)[0].notifiedAt, null);
    const retryAt = reminder.dueAt + 90_000;
    assert.equal(await notifyNextReminder(db, notify, retryAt), true);
    db.close();
    db = openReminders(filename);
    assert.equal(await notifyNextReminder(db, notify, retryAt), false);
    assert.deepEqual(notices, [reminder.id]);
    assert.equal(listReminders(db)[0].notifiedAt, retryAt);
});
