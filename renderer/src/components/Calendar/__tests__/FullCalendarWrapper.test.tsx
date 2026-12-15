import { createRef } from "react";
import { render } from "@testing-library/react";
import FullCalendarWrapper from "../FullCalendarWrapper";

const DATE = new Date(2026, 11, 24);

const CalendarStub = ({ dayCellContent }: any) => <div>{dayCellContent({ date: DATE, dayNumberText: "24" })}</div>;

const renderVacation = (status: number) =>
  render(
    <FullCalendarWrapper
      calendarDate={DATE}
      selectedDate={DATE}
      setSelectedDate={jest.fn()}
      daysOff={[{ date: DATE, duration: 8, description: "", type: 0, status }]}
      weekNumberRef={createRef() as any}
      workDurationByWeek={{}}
    >
      <CalendarStub />
    </FullCalendarWrapper>,
  ).container.querySelector("svg");

describe("FullCalendarWrapper vacation icon", () => {
  test("is dimmed and labelled while the vacation is only requested", () => {
    const icon = renderVacation(0);

    expect(icon).toHaveClass("opacity-40");
    expect(icon).toHaveTextContent("Vacation (requested), all day");
  });

  test("is fully visible once the vacation is approved", () => {
    const icon = renderVacation(1);

    expect(icon).not.toHaveClass("opacity-40");
    expect(icon).toHaveTextContent("Vacation, all day");
  });
});
