// Typed adapter interface (§10b). A real system is wired in by implementing
// one of these — no UI or schema changes required.

export interface WorklistPatient {
  id: string;
  mrn: string;
  name: string;
  dob?: string;
  sex?: string;
  accession?: string;
  studyDescription?: string;
  modality?: string;
  status?: string;
}

export interface IntegrationAdapter {
  test(): Promise<boolean>;
  fetchWorklist(): Promise<WorklistPatient[]>;
  pushReport(report: unknown): Promise<{ ok: boolean; id?: string }>;
}

// Base stub adapter — returns demo data so the connection-ready UI works
// end-to-end before a real endpoint is implemented.
abstract class BaseAdapter implements IntegrationAdapter {
  constructor(protected config: Record<string, string>) {}
  abstract readonly label: string;

  async test(): Promise<boolean> {
    // a real adapter would open an MLLP socket / hit a FHIR metadata endpoint /
    // C-ECHO the PACS. The stub validates that an endpoint was configured.
    return Object.values(this.config || {}).some((v) => !!v);
  }

  async fetchWorklist(): Promise<WorklistPatient[]> {
    return [
      { id: `${this.label}-1`, mrn: "100245", name: "Jordan Avery", dob: "1968-03-12", sex: "F", accession: "ACC-88213", studyDescription: "CT Chest w/o contrast", modality: "CT", status: "Scheduled" },
      { id: `${this.label}-2`, mrn: "100481", name: "Sam Whitfield", dob: "1955-11-02", sex: "M", accession: "ACC-88240", studyDescription: "CT Abdomen & Pelvis w/ contrast", modality: "CT", status: "In progress" },
      { id: `${this.label}-3`, mrn: "100502", name: "Priya Nair", dob: "1981-07-25", sex: "F", accession: "ACC-88255", studyDescription: "MRI Brain w/o contrast", modality: "MRI", status: "Scheduled" },
    ];
  }

  async pushReport(): Promise<{ ok: boolean; id?: string }> {
    return { ok: true, id: `${this.label}-${Date.now()}` };
  }
}

class FhirAdapter extends BaseAdapter {
  readonly label = "fhir";
}
class Hl7Adapter extends BaseAdapter {
  readonly label = "hl7";
}
class DicomAdapter extends BaseAdapter {
  readonly label = "dicom";
}
class GenericAdapter extends BaseAdapter {
  readonly label = "generic";
}

export function getAdapter(type: string, config: Record<string, string>): IntegrationAdapter {
  switch (String(type).toUpperCase()) {
    case "FHIR":
      return new FhirAdapter(config);
    case "HL7":
      return new Hl7Adapter(config);
    case "DICOM":
      return new DicomAdapter(config);
    default:
      return new GenericAdapter(config);
  }
}
