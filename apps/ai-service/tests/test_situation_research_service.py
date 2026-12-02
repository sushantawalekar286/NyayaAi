import json
import unittest
from uuid import uuid4

from fastapi import HTTPException
from app.schemas.situation_research import (
    DefenceAnalysisOutput,
    FactExtractionOutput,
    SituationResearchRequest,
)
from app.services.nvidia.nvidia_error_handler import NvidiaMalformedResponseError
from app.services.nvidia.nvidia_response_parser import parse_json_object
from app.services.situation_research_service import (
    DEFENCE_PROMPT,
    DEFENCE_SYSTEM_PROMPT,
    SituationResearchService,
)


def provision(act_code, section, source_id=None):
    source_id = source_id or f"source_{act_code.lower()}"
    return {
        "chunk_id": f"chunk_{act_code.lower()}_{section.replace('(', '_').replace(')', '')}",
        "source_id": source_id,
        "act_short_code": act_code,
        "act_name": f"{act_code} test corpus",
        "section_number": section,
        "section_heading": f"Provision {section}",
        "chunk_text": f"Text of provision {section} in {act_code}.",
        "page_number": 10,
        "source_file": f"data/legal-corpus/{act_code.lower()}.json",
        "retrieval_type": "lexical_exact_section",
        "validation_status": "VALIDATED",
    }


class FakeStatuteRetrieval:
    def __init__(self, primary, transitions=None):
        self.primary = primary
        self.transitions = transitions or []
        self.queries = []

    def retrieve(self, query, act_short_code=None, section_number=None, **kwargs):
        self.queries.append(query)
        if act_short_code:
            return [
                chunk for chunk in self.transitions
                if chunk["act_short_code"] == act_short_code
                and chunk["section_number"] == section_number
            ]
        return self.primary


class FakeJudgmentRetrieval:
    def __init__(self, results=None):
        self.results = results or []
        self.queries = []

    def search_judgments(self, query, limit):
        self.queries.append(query)
        return {
            "retrievalMode": "LEXICAL_FALLBACK",
            "statusMessage": "test corpus",
            "results": self.results[:limit],
        }


class FakeGeneration:
    is_live_ready = True
    model_name = "nvidia/nemotron-test"

    def __init__(self, facts, prosecution, defence):
        self.facts = facts
        self.prosecution = prosecution
        self.defence = defence
        self.calls = []

    def generate_json(self, prompt, system_prompt, **kwargs):
        self.calls.append({"prompt": prompt, "system_prompt": system_prompt})
        if "You extract facts" in system_prompt:
            data = self.facts
        elif "prosecution / claimant side" in system_prompt:
            data = self.prosecution
        elif "defence side" in system_prompt:
            data = self.defence
        else:
            raise AssertionError("Unexpected generation stage")
        return {"data": data}


class InputAwareGeneration:
    is_live_ready = True
    model_name = "nvidia/nemotron-test"

    def __init__(self):
        self.calls = []

    def generate_json(self, prompt, system_prompt, **kwargs):
        self.calls.append({"prompt": prompt, "system_prompt": system_prompt})
        if "You extract facts" in system_prompt:
            request_payload = json.loads(
                prompt.split("<UNTRUSTED_USER_SITUATION>\n", 1)[1].split(
                    "\n</UNTRUSTED_USER_SITUATION>", 1
                )[0]
            )
            situation = request_payload["situation"]
            return {"data": {
                "situationSummary": f"User-reported situation: {situation}",
                "parties": [],
                "timeline": [],
                "actions": [{
                    "factId": "F1",
                    "description": situation,
                    "provenance": "USER_REPORTED",
                }],
                "location": None,
                "harmOrLoss": [],
                "evidence": [],
                "missingOrContradictoryFacts": [],
                "followUpQuestions": [],
            }}

        fact_payload = json.loads(
            prompt.split("<UNTRUSTED_FACTS>", 1)[1].split("</UNTRUSTED_FACTS>", 1)[0]
        )
        situation = fact_payload["situationSummary"]
        if "prosecution / claimant side" in system_prompt:
            return {"data": {
                "summary": f"Prosecution test stage for: {situation}",
                "offences": [],
                "judgments": [],
            }}
        if "defence side" in system_prompt:
            return {"data": {
                "summary": f"Defence test stage for: {situation}",
                "defences": [],
                "judgments": [],
                "uncertainties": [],
            }}
        raise AssertionError("Unexpected generation stage")


class SituationResearchServiceTests(unittest.TestCase):
    def setUp(self):
        self.judgment = {
            "chunkId": "judgment_chunk_1",
            "sourceId": "judgment_source_1",
            "caseName": "D.K. Basu v. State of West Bengal",
            "court": "Supreme Court of India",
            "neutralCitation": "1997 INSC 105",
            "judgmentDate": "1997-12-18",
            "paraNumber": 11,
            "chunkText": "Retrieved judgment passage concerning safeguards.",
            "verificationStatus": "PENDING_VERIFICATION",
            "precedentClassification": "binding",
        }

    @staticmethod
    def facts(date_value="2025-03-10", contradictory=False, sparse=False):
        timeline = [] if sparse else [
            {
                "factId": "F2",
                "date": date_value,
                "description": "Incident occurred on the reported date.",
                "provenance": "USER_REPORTED",
            }
        ]
        if contradictory:
            timeline.append({
                "factId": "F3",
                "date": "2025-03-12",
                "description": "A second account gives a different incident date.",
                "provenance": "USER_REPORTED",
            })
        return {
            "situationSummary": "A reported incident for preliminary review.",
            "parties": [{
                "name": "Person A",
                "role": "person described by user",
                "allegationStatus": "ALLEGED",
            }],
            "timeline": timeline,
            "actions": [] if sparse else [{
                "factId": "F1",
                "description": "The user reports the described conduct.",
                "provenance": "USER_REPORTED",
            }],
            "location": None,
            "harmOrLoss": [],
            "evidence": [{
                "factId": "F4",
                "description": "A message may be available.",
                "provenance": "USER_REPORTED",
            }] if not sparse else [],
            "missingOrContradictoryFacts": [
                "The reported event date differs between accounts."
            ] if contradictory else [],
            "followUpQuestions": ["Which date is correct?"] if contradictory else [],
        }

    def make_service(self, act_section=None, facts=None, include_judgment=False, invalid_reference=False):
        source = provision(*act_section) if act_section else None
        primary = [source] if source else []
        transition_sources = [
            provision("BNS", "358"),
            provision("BNSS", "531"),
            provision("BSA", "170"),
        ]
        references = []
        if source:
            references = [{
                "actCode": source["act_short_code"],
                "section": "999" if invalid_reference else source["section_number"],
                "sourceId": "invented_source" if invalid_reference else source["source_id"],
                "chunkId": "invented_chunk" if invalid_reference else source["chunk_id"],
            }]
        judgments = [self.judgment] if include_judgment else []
        prosecution = {
            "summary": "Potential provision for advocate review.",
            "offences": [{
                "provision": references[0],
                "offenceName": "Model-suggested label",
                "explanation": "A possible legal issue requires review.",
                "ingredients": [{
                    "ingredient": "A relevant ingredient to be checked.",
                    "supportingFactIds": ["F1"],
                    "missingOrContradictingFacts": ["The precise surrounding circumstances are unknown."],
                }],
                "missingOrContradictingFacts": [],
                "evidenceNeeded": ["Obtain and authenticate relevant records."],
                "proceduralRequirements": [],
                "relatedJudgmentChunkIds": ["judgment_chunk_1"] if include_judgment else [],
            }] if references else [],
            "judgments": [{
                "chunkId": "judgment_chunk_1",
                "principle": "The retrieved decision discusses arrest safeguards.",
                "relevance": "It may inform safeguards if the facts and jurisdiction align.",
            }] if include_judgment else [],
        }
        defence = {
            "summary": "The defence assessment is separate and fact dependent.",
            "defences": [{
                "legalBasis": references,
                "argument": "Test whether the stated circumstances meet the legal threshold.",
                "applicabilityConditions": ["The complete record must be examined."],
                "supportingFactIds": ["F1"],
                "weakeningFacts": ["A complete account is not yet available."],
                "additionalFactsNeeded": ["Obtain the original record."],
                "relatedJudgmentChunkIds": ["judgment_chunk_1"] if include_judgment else [],
            }] if references or include_judgment else [],
            "judgments": [{
                "chunkId": "judgment_chunk_1",
                "principle": "The retrieved decision discusses arrest safeguards.",
                "relevance": "It may inform the defence analysis if applicable.",
            }] if include_judgment else [],
            "uncertainties": [],
        }
        generation = FakeGeneration(
            facts or self.facts(),
            prosecution,
            defence,
        )
        service = SituationResearchService(
            statute_retrieval_service=FakeStatuteRetrieval(
                primary,
                transition_sources,
            ),
            judgment_retrieval_service=FakeJudgmentRetrieval(judgments),
            generation_service=generation,
        )
        return service, generation

    def test_situation_scenarios_are_separately_analyzed_and_source_checked(self):
        scenarios = [
            ("alleged unlawful arrest", ("BNSS", "35"), "2025-03-10", False, False),
            ("reported property theft", ("BNS", "303"), "2025-03-10", False, False),
            ("breach of contract with no matching contract statute", None, None, False, False),
            ("reported assault", ("BNS", "115"), "2025-03-10", False, False),
            ("insufficient facts to identify the event", None, None, True, False),
            ("contradictory accounts of the event", ("BNS", "115"), "2025-03-10", False, True),
            ("pre-commencement alleged theft", ("IPC", "379"), "2023-06-05", False, False),
            ("post-commencement alleged theft", ("BNS", "303"), "2025-01-02", False, False),
        ]

        for description, legal_ref, incident_date, sparse, contradictory in scenarios:
            with self.subTest(situation=description):
                facts = self.facts(
                    date_value=incident_date or "unknown",
                    contradictory=contradictory,
                    sparse=sparse,
                )
                service, generation = self.make_service(
                    act_section=legal_ref,
                    facts=facts,
                )
                request = SituationResearchRequest(
                    situation=f"I need help researching: {description}",
                    incidentDate=incident_date,
                )
                result = service.analyze(request)

                if legal_ref:
                    self.assertEqual(len(generation.calls), 3)
                    self.assertIn("prosecution / claimant side", generation.calls[1]["system_prompt"])
                    self.assertIn("defence side", generation.calls[2]["system_prompt"])
                    self.assertTrue(result["sourcesAndVerification"]["citationVerification"]["allStructuredStatutesMatchedRetrievedSource"])
                else:
                    self.assertEqual(len(generation.calls), 1)
                    self.assertEqual(result["offences"], [])
                    self.assertEqual(result["defences"], [])
                    self.assertEqual(result["judgments"], [])

                if description.startswith("pre-commencement"):
                    self.assertEqual(
                        result["statutoryApplicability"]["criminalSubstantiveCode"],
                        "IPC_AS_STARTING_POINT",
                    )
                if description.startswith("post-commencement"):
                    self.assertEqual(
                        result["statutoryApplicability"]["criminalSubstantiveCode"],
                        "BNS_AS_STARTING_POINT",
                    )
                if contradictory:
                    self.assertIn(
                        "The reported event date differs between accounts.",
                        result["extractedFacts"]["missingOrContradictoryFacts"],
                    )

    def test_three_distinct_inputs_reach_fact_generation_and_retrieval(self):
        scenarios = [
            "A person is arrested without being informed of the grounds of arrest. His family is not informed, and he is allegedly kept in custody without being produced before a magistrate within 24 hours.",
            "A person purchases a residential property through a registered sale deed. Several months later, another person claims ownership of the same property using an older agreement. The buyer discovers that the seller may have concealed an existing dispute.",
            "A student receives a phone call from someone claiming to be a bank officer. The caller asks the student to share an OTP to verify the bank account. After sharing it, ₹45,000 is transferred from the student's account without authorization. The student has transaction records and call details.",
        ]
        statute_retrieval = FakeStatuteRetrieval([provision("BNS", "999")])
        judgment_retrieval = FakeJudgmentRetrieval()
        generation = InputAwareGeneration()
        service = SituationResearchService(
            statute_retrieval_service=statute_retrieval,
            judgment_retrieval_service=judgment_retrieval,
            generation_service=generation,
        )

        results = []
        request_ids = []
        for situation in scenarios:
            request_id = str(uuid4())
            request_ids.append(request_id)
            results.append(service.analyze(
                SituationResearchRequest(situation=situation),
                request_id=request_id,
            ))

        self.assertEqual(len(set(request_ids)), len(scenarios))
        self.assertEqual([query for query in statute_retrieval.queries], scenarios)
        self.assertEqual(judgment_retrieval.queries, scenarios)
        self.assertEqual(len(generation.calls), len(scenarios) * 3)
        for index, (situation, result) in enumerate(zip(scenarios, results)):
            fact_call = generation.calls[index * 3]
            prosecution_call = generation.calls[index * 3 + 1]
            defence_call = generation.calls[index * 3 + 2]
            self.assertIn(situation, fact_call["prompt"])
            self.assertIn(situation, prosecution_call["prompt"])
            self.assertIn(situation, defence_call["prompt"])
            self.assertEqual(result["requestId"], request_ids[index])
            self.assertIn(situation, result["extractedFacts"]["actions"][0]["description"])
            self.assertIn(situation, result["offenceAnalysisSummary"])
            self.assertIn(situation, result["defenceAnalysisSummary"])
            self.assertNotEqual(
                result["offenceAnalysisSummary"],
                result["defenceAnalysisSummary"],
            )
            self.assertEqual(
                result["generation"]["completedStages"],
                ["fact_extraction", "prosecution", "defence"],
            )

    def test_generation_failure_does_not_return_static_success_response(self):
        service, generation = self.make_service(act_section=("BNS", "303"))

        def fail_generation(*args, **kwargs):
            raise RuntimeError("provider unavailable")

        generation.generate_json = fail_generation
        with self.assertRaises(HTTPException) as raised:
            service.analyze(
                SituationResearchRequest(
                    situation="A detailed situation that needs live legal research."
                )
            )

        self.assertEqual(raised.exception.status_code, 503)

    def test_duplicate_fact_ids_from_model_are_renumbered_before_validation(self):
        facts = self.facts()
        facts["timeline"][0]["factId"] = facts["actions"][0]["factId"]
        facts["missingOrContradictoryFacts"] = "One detail needs clarification."
        generation = FakeGeneration(facts, {}, {})
        service = SituationResearchService(generation_service=generation)

        extracted = service._generate(
            "fact extraction prompt",
            "You extract facts",
            FactExtractionOutput,
        )
        fact_ids = [
            fact.factId
            for fact in [
                *extracted.timeline,
                *extracted.actions,
                *extracted.harmOrLoss,
                *extracted.evidence,
            ]
        ]

        self.assertEqual(len(fact_ids), len(set(fact_ids)))
        self.assertEqual(extracted.timeline[0].factId, "F1")
        self.assertEqual(extracted.actions[0].factId, "F2")
        self.assertEqual(
            extracted.missingOrContradictoryFacts,
            ["One detail needs clarification."],
        )

    def test_invalid_structured_output_gets_one_schema_repair_attempt(self):
        valid_facts = self.facts()

        class RepairGeneration:
            is_live_ready = True
            model_name = "nvidia/nemotron-test"

            def __init__(self):
                self.calls = []

            def generate_json(self, prompt, system_prompt, **kwargs):
                self.calls.append(prompt)
                if len(self.calls) == 1:
                    return {"data": {}, "rawText": "{}"}
                return {"data": valid_facts, "rawText": json.dumps(valid_facts)}

            def generate_text(self, prompt, system_prompt, **kwargs):
                self.calls.append(prompt)
                return {
                    "text": json.dumps(valid_facts),
                    "usage": {"totalTokens": 1},
                }

        generation = RepairGeneration()
        service = SituationResearchService(generation_service=generation)
        extracted = service._generate(
            "original situation-specific prompt",
            "You extract facts",
            FactExtractionOutput,
        )

        self.assertEqual(len(generation.calls), 2)
        self.assertIn("original situation-specific prompt", generation.calls[1])
        self.assertIn("Required JSON schema", generation.calls[1])
        self.assertEqual(
            extracted.situationSummary,
            valid_facts["situationSummary"],
        )

    def test_judgment_citation_uses_retrieved_record_and_pending_verification(self):
        service, _ = self.make_service(
            act_section=("BNSS", "35"),
            include_judgment=True,
        )
        result = service.analyze(
            SituationResearchRequest(
                situation="Police arrested a person without explaining the reason.",
                incidentDate="2025-03-10",
            )
        )

        self.assertEqual(len(result["judgments"]), 1)
        self.assertEqual(result["judgments"][0]["neutralCitation"] if "neutralCitation" in result["judgments"][0] else result["judgments"][0]["citation"], "1997 INSC 105")
        self.assertEqual(
            result["judgments"][0]["verificationStatus"],
            "PENDING_PRIMARY_SOURCE_VERIFICATION",
        )
        self.assertEqual(
            result["judgments"][0]["authorityClassification"],
            "SUPREME_COURT_BINDING_IF_NOT_OVERRULED",
        )

    def test_unsupported_model_provision_is_rejected(self):
        service, _ = self.make_service(
            act_section=("BNS", "303"),
            invalid_reference=True,
        )
        result = service.analyze(
            SituationResearchRequest(
                situation="A person reports that property was taken without permission.",
                incidentDate="2025-03-10",
            )
        )

        self.assertEqual(result["offences"], [])
        self.assertEqual(result["defences"], [])
        self.assertGreater(
            result["sourcesAndVerification"]["citationVerification"]["unsupportedModelReferencesRejected"],
            0,
        )

    def test_empty_retrieval_cannot_emit_model_citations(self):
        service, generation = self.make_service(
            act_section=None,
            facts=self.facts(sparse=True),
        )
        result = service.analyze(
            SituationResearchRequest(
                situation="A short account with no date, location, or other details."
            )
        )

        self.assertEqual(len(generation.calls), 1)
        self.assertEqual(
            result["analysisStatus"],
            "PARTIAL_NO_LEGAL_CONTEXT",
        )
        self.assertEqual(
            result["generation"]["completedStages"],
            ["fact_extraction"],
        )
        self.assertEqual(result["statutoryReferences"], [])
        self.assertEqual(result["judgments"], [])
        self.assertTrue(
            any("No relevant statutory or judgment source" in item for item in result["uncertainties"])
        )
        self.assertTrue(
            result["sourcesAndVerification"]["citationVerification"]["missingSourceDisclosed"]
        )

    def test_parse_json_object_extracts_fenced_and_prose_wrapped_json(self):
        wrapped = (
            "<think>Checking schema {not json}</think>\n"
            "Here is the corrected output:\n"
            "```json\n"
            '{"summary": "Valid summary", "defences": [], "judgments": [], "uncertainties": []}\n'
            "```\n"
            "End of response."
        )
        parsed = parse_json_object(wrapped)
        self.assertEqual(parsed["summary"], "Valid summary")
        self.assertEqual(parsed["defences"], [])

        with self.assertRaises(NvidiaMalformedResponseError):
            parse_json_object("No JSON object exists in this text.")

    def test_defence_schema_example_matches_pydantic_fields(self):
        example = json.loads(SituationResearchService._schema_json_example(DefenceAnalysisOutput))
        self.assertEqual(
            set(example.keys()),
            set(DefenceAnalysisOutput.model_fields.keys()),
        )
        self.assertIsInstance(example["defences"], list)
        self.assertIsInstance(example["judgments"], list)
        self.assertIsInstance(example["uncertainties"], list)
        self.assertIsInstance(example["defences"][0]["legalBasis"], list)

    def test_defence_repair_recovers_fenced_json_after_type_mismatch(self):
        invalid_first = {
            "summary": "Initial summary",
            "defences": [{
                "legalBasis": "N/A",
                "argument": "Breach of notice clause.",
                "applicabilityConditions": "Contract applies",
                "supportingFactIds": ["F1"],
                "weakeningFacts": [],
                "additionalFactsNeeded": [],
                "relatedJudgmentChunkIds": [],
            }],
            "judgments": [],
            "uncertainties": "Missing copy of contract",
        }
        repaired_valid = {
            "summary": "Repaired defence summary",
            "defences": [{
                "legalBasis": [],
                "argument": "Breach of notice clause.",
                "applicabilityConditions": ["Contract applies"],
                "supportingFactIds": ["F1"],
                "weakeningFacts": [],
                "additionalFactsNeeded": ["Signed employment agreement"],
                "relatedJudgmentChunkIds": [],
            }],
            "judgments": [],
            "uncertainties": ["Missing copy of contract"],
        }

        class DefenceRepairGeneration:
            is_live_ready = True
            model_name = "nvidia/nemotron-test"

            def __init__(self):
                self.calls = []

            def generate_json(self, prompt, system_prompt, **kwargs):
                self.calls.append(("json", prompt))
                return {"data": invalid_first, "rawText": json.dumps(invalid_first)}

            def generate_text(self, prompt, system_prompt, **kwargs):
                self.calls.append(("text", prompt))
                return {
                    "text": f"```json\n{json.dumps(repaired_valid)}\n```",
                    "usage": {"totalTokens": 12},
                }

        generation = DefenceRepairGeneration()
        service = SituationResearchService(generation_service=generation)
        defence = service._generate(
            DEFENCE_PROMPT.format(
                facts="{}",
                applicability="{}",
                statutes="[]",
                judgments="[]",
                schemaExample=SituationResearchService._schema_json_example(DefenceAnalysisOutput),
            ),
            DEFENCE_SYSTEM_PROMPT,
            DefenceAnalysisOutput,
        )

        self.assertEqual(len(generation.calls), 2)
        self.assertEqual(defence.summary, "Repaired defence summary")
        self.assertEqual(defence.uncertainties, ["Missing copy of contract"])
        self.assertEqual(defence.defences[0].legalBasis, [])

    def test_malformed_json_and_missing_required_fields_fail_controlled_after_repair(self):
        class MalformedGeneration:
            is_live_ready = True
            model_name = "nvidia/nemotron-test"

            def __init__(self):
                self.calls = 0

            def generate_json(self, prompt, system_prompt, **kwargs):
                self.calls += 1
                raise NvidiaMalformedResponseError("Model response did not contain a valid JSON object.")

            def generate_text(self, prompt, system_prompt, **kwargs):
                self.calls += 1
                return {"text": "Still not valid JSON", "usage": {"totalTokens": 5}}

        malformed_service = SituationResearchService(generation_service=MalformedGeneration())
        with self.assertRaises(HTTPException) as malformed_exc:
            malformed_service._generate("prompt", DEFENCE_SYSTEM_PROMPT, DefenceAnalysisOutput)
        self.assertEqual(malformed_exc.exception.status_code, 502)
        self.assertIn("unparseable DefenceAnalysisOutput after one schema repair", malformed_exc.exception.detail)
        self.assertEqual(malformed_service.generation_service.calls, 2)

        class MissingRequiredFieldGeneration:
            is_live_ready = True
            model_name = "nvidia/nemotron-test"

            def __init__(self):
                self.calls = 0

            def generate_json(self, prompt, system_prompt, **kwargs):
                self.calls += 1
                return {"data": {}, "rawText": "{}"}

            def generate_text(self, prompt, system_prompt, **kwargs):
                self.calls += 1
                return {
                    "text": json.dumps({
                        "defences": [{
                            "legalBasis": "N/A",
                            "argument": "Test",
                            "applicabilityConditions": [],
                            "supportingFactIds": [],
                            "weakeningFacts": [],
                            "additionalFactsNeeded": [],
                            "relatedJudgmentChunkIds": [],
                        }],
                        "judgments": [],
                        "uncertainties": [],
                    }),
                    "usage": {"totalTokens": 10},
                }

        missing_service = SituationResearchService(generation_service=MissingRequiredFieldGeneration())
        with self.assertRaises(HTTPException) as invalid_exc:
            missing_service._generate("prompt", DEFENCE_SYSTEM_PROMPT, DefenceAnalysisOutput)
        self.assertEqual(invalid_exc.exception.status_code, 502)
        self.assertIn("invalid DefenceAnalysisOutput after one schema repair", invalid_exc.exception.detail)
        self.assertIn("summary", invalid_exc.exception.detail)
        self.assertIn("defences.0.legalBasis", invalid_exc.exception.detail)
        self.assertEqual(missing_service.generation_service.calls, 2)


if __name__ == "__main__":
    unittest.main()
