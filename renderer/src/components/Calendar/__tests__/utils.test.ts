import { ReportActivity } from "@/helpers/utils/types";
import { IPC_MAIN_CHANNELS } from "@electron/helpers/constants";
import { getDayValidationTitle, getFormattedReports, loadHolidaysAndVacations } from "../utils";

jest.mock("@/utils/onlineStatus", () => ({ isOnline: jest.fn().mockResolvedValue(true) }));

const activity = (overrides: Partial<ReportActivity> = {}): ReportActivity => ({
  id: 1,
  from: "09:00",
  to: "10:00",
  duration: 3600000,
  project: "timetracker",
  activity: "coding",
  description: "feature",
  validation: { isValid: true },
  ...overrides,
});

describe("getDayValidationTitle", () => {
  test("returns an empty string when all activities are valid", () => {
    expect(getDayValidationTitle([activity()])).toBe("");
  });

  test("includes the time range and validation message for an invalid activity", () => {
    expect(
      getDayValidationTitle([
        activity({
          validation: { isValid: false, description: "Negative or zero duration" },
        }),
      ]),
    ).toBe("09:00 - 10:00: Negative or zero duration");
  });

  test("lists each invalid activity on its own line", () => {
    expect(
      getDayValidationTitle([
        activity({
          from: "09:00",
          to: "10:00",
          validation: { isValid: false, description: "The project must be specified in the activity" },
        }),
        activity({
          id: 2,
          from: "11:00",
          to: "12:00",
          validation: { isValid: true },
        }),
        activity({
          id: 3,
          from: "14:00",
          to: "15:00",
          validation: { isValid: false, description: "Negative or zero duration" },
        }),
      ]),
    ).toBe("09:00 - 10:00: The project must be specified in the activity\n14:00 - 15:00: Negative or zero duration");
  });
});

describe("getFormattedReports", () => {
  test("sets a validation title when a day has invalid activities", () => {
    const [report] = getFormattedReports([
      {
        reportDate: "20260207",
        data: "09:00 - timetracker - coding - feature\n09:00 - !",
      },
    ]);

    expect(report.isValid).toBe(false);
    expect(report.validationTitle).toBe("09:00 - 09:00: Negative or zero duration");
  });

  test("does not treat a missing activity and description as a calendar error", () => {
    const [report] = getFormattedReports([
      {
        reportDate: "20260207",
        data: "09:00 - timetracker\n10:00 - !",
      },
    ]);

    expect(report.isValid).toBe(true);
    expect(report.validationTitle).toBe("");
  });

  test("leaves the validation title empty when the day is valid", () => {
    const [report] = getFormattedReports([
      {
        reportDate: "20260207",
        data: "09:00 - timetracker - coding - feature\n10:00 - !",
      },
    ]);

    expect(report.isValid).toBe(true);
    expect(report.validationTitle).toBe("");
  });

  test("flags a day when a break goes backwards and work intervals overlap", () => {
    const [report] = getFormattedReports([
      {
        reportDate: "20260207",
        data: [
          "09:00 - fraktus - calc - Calc UI accessibility improvements",
          "14:00 - !",
          "13:00 - fraktus - test",
          "16:45 - ",
        ].join("\n"),
      },
    ]);

    expect(report.isValid).toBe(false);
    expect(report.validationTitle).toBe(
      [
        "09:00 - 14:00: Intersection of time intervals",
        "14:00 - 13:00: Negative or zero duration",
        "13:00 - 16:45: Intersection of time intervals",
      ].join("\n"),
    );
  });
});

describe("loadHolidaysAndVacations", () => {
  const calendarDate = new Date(2026, 5, 15);
  const period = {
    dateFrom: "2026-06-10T00:00:00",
    dateTo: "2026-06-10T00:00:00",
    quantity: 8,
    description: "Holiday",
    type: 2,
    status: 1,
  };
  const originalIpcRenderer = global.ipcRenderer;
  let invoke: jest.Mock;

  const countCalls = (channel: string) => invoke.mock.calls.filter(([name]) => name === channel).length;

  const mockIpc = (getVacations: (token?: string) => unknown) => {
    let stored = JSON.stringify({ refreshToken: "refresh-1", userEmail: "user@example.com" });

    invoke = jest.fn(async (channel: string, token?: string) =>
      channel === IPC_MAIN_CHANNELS.TIMETRACKER_REFRESH_PLANNER_TOKEN
        ? { access_token: "access-2", refresh_token: "refresh-2" }
        : getVacations(token),
    );
    (global as any).ipcRenderer = {
      sendSync: jest.fn(() => stored),
      send: jest.fn((_channel: string, _key: string, value: string) => {
        stored = value;
      }),
      invoke,
    };
  };

  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    (global as any).ipcRenderer = originalIpcRenderer;
  });

  test("gets a token and retries when the stored user has none", async () => {
    mockIpc((token) => (token === "access-2" ? { periods: [period] } : "invalid_token"));

    const daysOff = await loadHolidaysAndVacations(calendarDate);

    expect(daysOff).toEqual([
      { date: new Date(period.dateFrom), duration: 8, description: "Holiday", type: 2, status: 1 },
    ]);
    expect(countCalls(IPC_MAIN_CHANNELS.TIMETRACKER_REFRESH_PLANNER_TOKEN)).toBe(1);
  });

  test("refreshes only once when the new token is rejected too", async () => {
    mockIpc(() => "invalid_token");

    expect(await loadHolidaysAndVacations(calendarDate)).toEqual([]);
    expect(countCalls(IPC_MAIN_CHANNELS.TIMETRACKER_REFRESH_PLANNER_TOKEN)).toBe(1);
    expect(countCalls(IPC_MAIN_CHANNELS.TIMETRACKER_GET_VACATIONS)).toBe(2);
  });
});
