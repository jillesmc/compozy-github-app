import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";

import { confirmMarker, marker, parsePass } from "../src/rules.ts";
import { confirmBody } from "../src/tools/confirm_review.ts";
import { BOT, HEAD, OLD_HEAD, REPO, review } from "./fixtures.ts";
import { failure, harness } from "./helpers.ts";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => {
  h = await harness();
});
afterEach(async () => {
  await h.close();
});

const input = (extra: Record<string, unknown> = {}) => ({ repo: REPO, number: 231, head_sha: HEAD, ...extra });
const pass1 = () => review(BOT, "CHANGES_REQUESTED", HEAD, `${marker(HEAD, 1)}\n\nmajor: convention change`, 2849182211);

describe("confirm_review", () => {
  test("approves a head the app reviewed, with the confirmed marker", async () => {
    h.gh.state.reviews = [pass1()];
    const result = await h.call("confirm_review", input());
    assert.equal(result.event, "APPROVE");
    const posts = h.posts();
    assert.equal(posts.length, 1);
    assert.equal(posts[0]!.body.commit_id, HEAD);
    assert.equal(posts[0]!.body.event, "APPROVE");
    assert.equal(posts[0]!.body.body.split("\n")[0], confirmMarker(HEAD));
  });

  test("a head the app never reviewed → not_reviewed_on_head; a human's marker does not count; no POST", async () => {
    h.gh.state.reviews = [review("octocat", "COMMENTED", HEAD, marker(HEAD, 1)), review(BOT, "APPROVED", OLD_HEAD, marker(OLD_HEAD, 1))];
    assert.equal((await failure(h.call("confirm_review", input()))).code, "not_reviewed_on_head");
    assert.equal(h.posts().length, 0);
  });

  test("a head already confirmed → already_confirmed_head; no second POST", async () => {
    h.gh.state.reviews = [pass1(), review(BOT, "APPROVED", HEAD, `${confirmMarker(HEAD)}\n\nok`, 2849190058)];
    assert.equal((await failure(h.call("confirm_review", input()))).code, "already_confirmed_head");
    assert.equal(h.posts().length, 0);
  });

  test("a moved head → head_moved; no POST", async () => {
    h.gh.state.reviews = [pass1()];
    h.gh.state.pr.head.sha = OLD_HEAD;
    assert.equal((await failure(h.call("confirm_review", input()))).code, "head_moved");
    assert.equal(h.posts().length, 0);
  });

  test("the confirmed approval is not a review pass, so it never blocks or replaces pass 1/2", () => {
    assert.equal(parsePass(confirmBody(HEAD)), null);
  });
});
