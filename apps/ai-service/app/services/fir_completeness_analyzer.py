from typing import Dict, Any, List, Optional
from app.schemas.fir_analysis import CompletenessItem


class FIRCompletenessAnalyzer:
    """
    Evaluates FIR completeness across core procedural and factual elements.
    Strictly follows epistemic modesty: elements not found in the uploaded document
    are noted as 'Not found in the uploaded document', never as a police failure.
    """

    CORE_FIELDS = [
        ("FIR Number", "fir_number"),
        ("Registration Date", "registration_date"),
        ("Police Station", "police_station"),
        ("District & State", "district_state"),
        ("Complainant Details", "complainant"),
        ("Accused / Suspect Details", "accused"),
        ("Incident Date & Time", "incident_time"),
        ("Incident Location", "incident_location"),
        ("Allegations Detailed", "allegations"),
        ("Cited Legal Provisions", "legal_provisions"),
        ("Witness Information", "witnesses"),
        ("Evidence & Material References", "evidence"),
        ("Investigating Officer", "investigating_officer"),
    ]

    def analyze_completeness(
        self,
        fir_id_data: Dict[str, Any],
        people: List[Dict[str, Any]],
        allegations: List[Dict[str, Any]],
        timeline: List[Dict[str, Any]],
        witnesses: List[Dict[str, Any]],
        evidence: List[Dict[str, Any]],
        provisions: List[Dict[str, Any]],
        investigation: List[Dict[str, Any]],
    ) -> List[CompletenessItem]:
        items: List[CompletenessItem] = []

        # 1. FIR Number
        val = fir_id_data.get("firNumber") or fir_id_data.get("fir_number")
        if val and len(str(val).strip()) > 1:
            items.append(CompletenessItem(
                fieldName="FIR Number",
                status="PRESENT",
                observation=f"FIR Number '{val}' is explicitly recorded in the document.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="FIR Number",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 2. Registration Date
        val = fir_id_data.get("registrationDate") or fir_id_data.get("registration_date")
        if val:
            items.append(CompletenessItem(
                fieldName="Registration Date",
                status="PRESENT",
                observation=f"FIR registration date '{val}' is recorded.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Registration Date",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 3. Police Station
        val = fir_id_data.get("policeStation") or fir_id_data.get("police_station")
        if val:
            items.append(CompletenessItem(
                fieldName="Police Station",
                status="PRESENT",
                observation=f"Police station '{val}' is recorded.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Police Station",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 4. District & State
        dist = fir_id_data.get("district")
        st = fir_id_data.get("state")
        if dist or st:
            loc_str = f"District: {dist or 'Not stated'}, State: {st or 'Not stated'}"
            items.append(CompletenessItem(
                fieldName="District & State",
                status="PRESENT",
                observation=f"Jurisdictional territory recorded ({loc_str}).",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="District & State",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 5. Complainant Details
        complainants = [p for p in people if p.get("role") in ["COMPLAINANT", "INFORMANT"]]
        if complainants:
            names = ", ".join([c.get("name", "Unnamed") for c in complainants])
            items.append(CompletenessItem(
                fieldName="Complainant Details",
                status="PRESENT",
                observation=f"Complainant/Informant identified: {names}.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Complainant Details",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 6. Accused Details
        accused_persons = [p for p in people if p.get("role") in ["ACCUSED", "SUSPECT"]]
        if accused_persons:
            names = ", ".join([a.get("name", "Unnamed") for a in accused_persons])
            items.append(CompletenessItem(
                fieldName="Accused / Suspect Details",
                status="PRESENT",
                observation=f"Accused/suspect named in document: {names} (allegations pending adjudication).",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Accused / Suspect Details",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document (may be against unknown persons).",
            ))

        # 7. Incident Date & Time
        inc_d = fir_id_data.get("incidentDate") or fir_id_data.get("incident_date")
        inc_t = fir_id_data.get("incidentTime") or fir_id_data.get("incident_time")
        if inc_d or inc_t:
            items.append(CompletenessItem(
                fieldName="Incident Date & Time",
                status="PRESENT",
                observation=f"Alleged occurrence time noted: Date: {inc_d or 'Not stated'}, Time: {inc_t or 'Not stated'}.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Incident Date & Time",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 8. Incident Location
        loc = fir_id_data.get("incidentLocation") or fir_id_data.get("incident_location")
        if loc:
            items.append(CompletenessItem(
                fieldName="Incident Location",
                status="PRESENT",
                observation=f"Place of alleged occurrence recorded: '{loc}'.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Incident Location",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 9. Allegations Detailed
        if allegations:
            items.append(CompletenessItem(
                fieldName="Allegations Detailed",
                status="PRESENT",
                observation=f"{len(allegations)} distinct factual allegations recorded.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Allegations Detailed",
                status="UNCLEAR",
                observation="Factual allegations are not distinctly structured in the uploaded text.",
            ))

        # 10. Cited Legal Provisions
        if provisions:
            sec_texts = [p.get("citationText") or p.get("citation_text") or f"{p.get('sectionNumber')} {p.get('actShortCode')}" for p in provisions]
            items.append(CompletenessItem(
                fieldName="Cited Legal Provisions",
                status="PRESENT",
                observation=f"Provisions cited in document: {', '.join(sec_texts[:4])}.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Cited Legal Provisions",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 11. Witness Information
        if witnesses:
            w_names = ", ".join([w.get("name", "Witness") for w in witnesses])
            items.append(CompletenessItem(
                fieldName="Witness Information",
                status="PRESENT",
                observation=f"Witnesses referenced in narrative: {w_names}.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Witness Information",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 12. Evidence & Material References
        if evidence:
            ev_desc = ", ".join([e.get("evidenceType", "Item") for e in evidence])
            items.append(CompletenessItem(
                fieldName="Evidence & Material References",
                status="PRESENT",
                observation=f"Materials or potential evidence referenced: {ev_desc}.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Evidence & Material References",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        # 13. Investigating Officer
        io = fir_id_data.get("investigatingOfficer") or fir_id_data.get("investigating_officer")
        io_actions = [inv for inv in investigation if inv.get("officerName")]
        if io or io_actions:
            name = io or io_actions[0].get("officerName")
            items.append(CompletenessItem(
                fieldName="Investigating Officer",
                status="PRESENT",
                observation=f"Investigating Officer referenced: '{name}'.",
            ))
        else:
            items.append(CompletenessItem(
                fieldName="Investigating Officer",
                status="NOT_MENTIONED",
                observation="Not found in the uploaded document.",
            ))

        return items


default_fir_completeness_analyzer = FIRCompletenessAnalyzer()
