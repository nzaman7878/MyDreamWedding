import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  InputField,
  NumericBadge,
  SelectField,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TextAreaField,
} from "../../src/components/ui";
import { formatINR } from "../../src/lib/format";

afterEach(cleanup);

describe("Badge", () => {
  test("renders semantic status and numeric badges", () => {
    render(
      <div>
        <Badge variant="success" dot>
          Attending
        </Badge>
        <NumericBadge value={32} label="32 completed tasks" />
      </div>,
    );

    expect(screen.getByText("Attending").closest('[role="status"]')).not.toBeNull();
    const numeric = screen.getByRole("status", { name: "32 completed tasks" });
    expect(numeric.textContent).toBe("32");
    expect(numeric.className).toContain("tabular-nums");
  });
});

describe("Button", () => {
  test("defaults to type=button, maintains 44px touch target, and exposes focus ring classes", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Plan Your Wedding</Button>);

    const button = screen.getByRole("button", { name: "Plan Your Wedding" });
    expect(button.getAttribute("type")).toBe("button");
    expect(button.className).toContain("min-h-[44px]");
    expect(button.className).toContain("focus-visible:ring-2");

    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test("blocks clicks when disabled or loading", () => {
    const onClick = vi.fn();
    render(
      <div>
        <Button disabled onClick={onClick}>
          Save Changes
        </Button>
        <Button isLoading onClick={onClick}>
          Confirm RSVP
        </Button>
      </div>,
    );

    const disabledBtn = screen.getByRole("button", { name: "Save Changes" }) as HTMLButtonElement;
    const loadingBtn = screen.getByRole("button", { name: "Confirm RSVP" }) as HTMLButtonElement;

    expect(disabledBtn.disabled).toBe(true);
    expect(loadingBtn.disabled).toBe(true);
    expect(loadingBtn.getAttribute("aria-busy")).toBe("true");

    fireEvent.click(disabledBtn);
    fireEvent.click(loadingBtn);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("Form controls", () => {
  test("links labels, hints, and error alerts accessibly on InputField", () => {
    render(
      <div>
        <InputField
          label="Guest Full Name"
          hint="Displayed on the digital invitation."
          placeholder="e.g. Vikram Patel"
        />
        <InputField
          label="Wedding Date"
          defaultValue="Invalid"
          required
          error="Please enter a valid date."
        />
      </div>,
    );

    const guestInput = screen.getByLabelText("Guest Full Name");
    const hintId = guestInput.getAttribute("aria-describedby");
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId!)?.textContent).toBe(
      "Displayed on the digital invitation.",
    );

    const dateInput = screen.getByLabelText(/Wedding Date/);
    expect(dateInput.getAttribute("aria-invalid")).toBe("true");
    expect(dateInput.hasAttribute("required")).toBe(true);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Please enter a valid date.");
    expect(dateInput.getAttribute("aria-describedby")).toBe(alert.id);
  });

  test("wires TextAreaField and SelectField labels and disabled state", () => {
    render(
      <div>
        <TextAreaField label="Welcome Message" defaultValue="Join our celebration." />
        <SelectField
          label="Ceremony"
          placeholder="Select an event"
          disabled
          options={[
            { value: "mehendi", label: "Mehendi" },
            { value: "wedding", label: "Wedding" },
          ]}
        />
      </div>,
    );

    const notes = screen.getByLabelText("Welcome Message") as HTMLTextAreaElement;
    expect(notes.value).toBe("Join our celebration.");

    const select = screen.getByLabelText("Ceremony") as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(screen.getByRole("option", { name: "Mehendi" })).toBeTruthy();
  });
});

describe("Card, Table, EmptyState, and ErrorState", () => {
  test("renders Card sections and Table with semantic headers and tabular numbers", () => {
    render(
      <div>
        <Card interactive>
          <CardHeader>
            <div>
              <CardTitle>Mehendi Afternoon</CardTitle>
              <CardDescription>12 February 2027 · 2:00 PM</CardDescription>
            </div>
          </CardHeader>
          <CardContent>Royal Heritage Resort, Udaipur</CardContent>
          <CardFooter>
            <Button variant="outline">View Event</Button>
          </CardFooter>
        </Card>

        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Expense Title</TableHeaderCell>
              <TableHeaderCell align="right" aria-sort="descending">
                Amount
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow selected>
              <TableCell>Floral Mandap</TableCell>
              <TableCell align="right" numeric>
                {formatINR(48500000)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>,
    );

    expect(screen.getByRole("heading", { name: "Mehendi Afternoon" })).toBeTruthy();
    const amountHeader = screen.getByRole("columnheader", { name: "Amount" });
    expect(amountHeader.getAttribute("scope")).toBe("col");
    expect(amountHeader.getAttribute("aria-sort")).toBe("descending");

    const row = screen.getByText("Floral Mandap").closest("tr");
    expect(row?.getAttribute("aria-selected")).toBe("true");
    const amountCell = screen.getByText("₹4,85,000");
    expect(amountCell.className).toContain("tabular-nums");
  });

  test("renders EmptyState and ErrorState with actions", () => {
    render(
      <div>
        <EmptyState
          title="No guests added yet"
          description="Add your first family household to start sending invitations."
          action={<Button>Add Guest</Button>}
        />
        <ErrorState
          message="Could not load wedding events."
          action={<Button variant="outline">Retry Loading</Button>}
        />
      </div>,
    );

    expect(screen.getByRole("heading", { name: "No guests added yet" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add Guest" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Could not load wedding events.");
    expect(screen.getByRole("button", { name: "Retry Loading" })).toBeTruthy();
  });
});
