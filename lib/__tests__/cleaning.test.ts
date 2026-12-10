import {
  assignTasksToRoommates,
  filterTasksByRoommate,
  rotateCleaningTasks,
} from "@/lib/cleaning";
import type { CleaningTask, Roommate } from "@/types";

const makeRoommate = (id: string, name: string): Roommate => ({
  id,
  name,
  avatarColor: "#000000",
  initials: name.slice(0, 2).toUpperCase(),
});

const alice = makeRoommate("u1", "Alice");
const bob = makeRoommate("u2", "Bob");
const carol = makeRoommate("u3", "Carol");

const makeTask = (id: string, assigneeId: string): CleaningTask => ({
  id,
  title: `Task ${id}`,
  icon: "sparkles",
  assigneeId,
  frequency: "weekly",
  dueLabel: "Today",
  done: false,
});

describe("assignTasksToRoommates", () => {
  it("clears assignees when the roommate list is empty without mutating input", () => {
    const tasks = [makeTask("t1", "u1"), makeTask("t2", "u2")];
    const result = assignTasksToRoommates(tasks, []);

    expect(result.map((t) => t.assigneeId)).toEqual(["", ""]);
    expect(tasks[0].assigneeId).toBe("u1");
  });

  it("assigns all unassigned or stale tasks to a single roommate", () => {
    const tasks = [makeTask("t1", ""), makeTask("t2", "stale"), makeTask("t3", "u1")];
    const result = assignTasksToRoommates(tasks, [alice]);

    expect(result.map((t) => t.assigneeId)).toEqual(["u1", "u1", "u1"]);
  });

  it("preserves valid assignees and assigns stale/empty tasks round-robin by index", () => {
    const tasks = [
      makeTask("t1", "stale"), // index 0 -> u1
      makeTask("t2", "u3"),    // valid -> preserved as u3
      makeTask("t3", ""),      // index 2 -> u3
      makeTask("t4", "stale"), // index 3 -> u1 (wraps around 3 roommates)
    ];

    const result = assignTasksToRoommates(tasks, [alice, bob, carol]);
    expect(result.map((t) => t.assigneeId)).toEqual(["u1", "u3", "u3", "u1"]);
  });

  it("returns an empty array when given no tasks", () => {
    expect(assignTasksToRoommates([], [alice, bob])).toEqual([]);
  });
});

describe("rotateCleaningTasks", () => {
  it("returns tasks unchanged for empty or single-roommate lists", () => {
    const tasks = [makeTask("t1", "u1")];
    expect(rotateCleaningTasks(tasks, [])).toEqual(tasks);
    expect(rotateCleaningTasks(tasks, [alice])).toEqual(tasks);
  });

  it("rotates assignments forward and wraps around from last roommate to first", () => {
    const tasks = [
      makeTask("t1", "u1"),
      makeTask("t2", "u2"),
      makeTask("t3", "u3"),
    ];
    const roommates = [alice, bob, carol];

    const once = rotateCleaningTasks(tasks, roommates);
    expect(once.map((t) => t.assigneeId)).toEqual(["u2", "u3", "u1"]);

    const twice = rotateCleaningTasks(once, roommates);
    expect(twice.map((t) => t.assigneeId)).toEqual(["u3", "u1", "u2"]);

    const fullCycle = rotateCleaningTasks(twice, roommates);
    expect(fullCycle.map((t) => t.assigneeId)).toEqual(["u1", "u2", "u3"]);
  });

  it("falls back to the first roommate when a task has an unknown or empty assigneeId", () => {
    const tasks = [makeTask("t1", ""), makeTask("t2", "removed-user")];
    const rotated = rotateCleaningTasks(tasks, [alice, bob]);

    expect(rotated.map((t) => t.assigneeId)).toEqual(["u1", "u1"]);
  });
});

describe("filterTasksByRoommate", () => {
  const tasks = [
    makeTask("t1", "u1"),
    makeTask("t2", "u2"),
    makeTask("t3", "u1"),
  ];

  it("returns all tasks when selectedPersonId is 'all'", () => {
    expect(filterTasksByRoommate(tasks, "all")).toEqual(tasks);
  });

  it("filters tasks to only the selected roommate", () => {
    expect(filterTasksByRoommate(tasks, "u1").map((t) => t.id)).toEqual(["t1", "t3"]);
    expect(filterTasksByRoommate(tasks, "u2").map((t) => t.id)).toEqual(["t2"]);
    expect(filterTasksByRoommate(tasks, "u3")).toEqual([]);
  });
});
