import { beforeEach, describe, expect, it } from "vitest";
import { usePatientStore } from "./patientStore";

describe("patientStore temporary completed queue", () => {
  beforeEach(() => {
    usePatientStore.getState().reset();
    usePatientStore.setState({
      patients: [
        { id: "patient-1", mrn: "001", name: "Patient One", source: "local" },
        { id: "patient-2", mrn: "002", name: "Patient Two", source: "local" },
      ],
      loaded: true,
    });
  });

  it("moves a patient into the in-memory completed set without deleting registration data", () => {
    usePatientStore.getState().completePatient("patient-1");
    usePatientStore.getState().completePatient("patient-1");

    expect(usePatientStore.getState().patients).toHaveLength(2);
    expect(usePatientStore.getState().completedPatientIds).toEqual(["patient-1"]);
  });

  it("clears completed patient state with the authenticated session", () => {
    usePatientStore.getState().completePatient("patient-1");
    usePatientStore.getState().reset();

    expect(usePatientStore.getState().completedPatientIds).toEqual([]);
    expect(usePatientStore.getState().patients).toEqual([]);
  });
});
