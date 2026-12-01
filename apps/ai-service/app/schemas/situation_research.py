from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class SituationResearchRequest(StrictModel):
    situation: str = Field(..., min_length=10, max_length=12000)
    incidentDate: Optional[str] = Field(None, max_length=100)
    location: Optional[str] = Field(None, max_length=500)
    peopleInvolved: Optional[str] = Field(None, max_length=3000)
    actionsTaken: Optional[str] = Field(None, max_length=3000)
    evidenceAvailable: Optional[str] = Field(None, max_length=3000)


class ExtractedParty(StrictModel):
    name: str = Field(..., min_length=1, max_length=300)
    role: str = Field(..., min_length=1, max_length=200)
    allegationStatus: Literal["ALLEGED", "USER_REPORTED", "UNKNOWN"] = "ALLEGED"


class ExtractedFact(StrictModel):
    factId: str = Field(..., pattern=r"^F[0-9]{1,3}$")
    description: str = Field(..., min_length=1, max_length=1000)
    provenance: Literal["USER_REPORTED", "AI_INFERRED", "UNKNOWN"]


class TimelineFact(StrictModel):
    factId: str = Field(..., pattern=r"^F[0-9]{1,3}$")
    date: str = Field(..., min_length=1, max_length=100)
    description: str = Field(..., min_length=1, max_length=1000)
    provenance: Literal["USER_REPORTED", "AI_INFERRED", "UNKNOWN"]


class FactExtractionOutput(StrictModel):
    situationSummary: str = Field(..., min_length=1, max_length=3000)
    parties: List[ExtractedParty] = Field(default_factory=list, max_length=30)
    timeline: List[TimelineFact] = Field(default_factory=list, max_length=50)
    actions: List[ExtractedFact] = Field(default_factory=list, max_length=50)
    location: Optional[str] = Field(None, max_length=500)
    harmOrLoss: List[ExtractedFact] = Field(default_factory=list, max_length=30)
    evidence: List[ExtractedFact] = Field(default_factory=list, max_length=50)
    missingOrContradictoryFacts: List[str] = Field(default_factory=list, max_length=30)
    followUpQuestions: List[str] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def unique_fact_ids(self):
        ids = [
            fact.factId
            for fact in [*self.timeline, *self.actions, *self.harmOrLoss, *self.evidence]
        ]
        if len(ids) != len(set(ids)):
            raise ValueError("Fact identifiers must be unique.")
        return self


class ProvisionReference(StrictModel):
    actCode: str = Field(..., min_length=1, max_length=30)
    section: str = Field(..., pattern=r"^[0-9]+[A-Za-z]*(?:\([0-9A-Za-z]+\))*$")
    sourceId: str = Field(..., min_length=1, max_length=300)
    chunkId: str = Field(..., min_length=1, max_length=300)


class OffenceIngredient(StrictModel):
    ingredient: str = Field(..., min_length=1, max_length=1000)
    supportingFactIds: List[str] = Field(default_factory=list, max_length=30)
    missingOrContradictingFacts: List[str] = Field(default_factory=list, max_length=30)


class ProceduralRequirement(StrictModel):
    description: str = Field(..., min_length=1, max_length=1000)
    legalBasis: List[ProvisionReference] = Field(..., min_length=1, max_length=10)


class PotentialOffence(StrictModel):
    provision: ProvisionReference
    offenceName: str = Field(..., min_length=1, max_length=300)
    explanation: str = Field(..., min_length=1, max_length=2000)
    ingredients: List[OffenceIngredient] = Field(..., min_length=1, max_length=20)
    missingOrContradictingFacts: List[str] = Field(default_factory=list, max_length=30)
    evidenceNeeded: List[str] = Field(default_factory=list, max_length=30)
    proceduralRequirements: List[ProceduralRequirement] = Field(default_factory=list, max_length=20)
    relatedJudgmentChunkIds: List[str] = Field(default_factory=list, max_length=20)


class ProsecutionAnalysisOutput(StrictModel):
    offences: List[PotentialOffence] = Field(default_factory=list, max_length=20)
    judgments: List["JudgmentAssessment"] = Field(default_factory=list, max_length=20)
    summary: str = Field(..., min_length=1, max_length=3000)


class PotentialDefence(StrictModel):
    legalBasis: List[ProvisionReference] = Field(default_factory=list, max_length=20)
    argument: str = Field(..., min_length=1, max_length=2000)
    applicabilityConditions: List[str] = Field(default_factory=list, max_length=20)
    supportingFactIds: List[str] = Field(default_factory=list, max_length=30)
    weakeningFacts: List[str] = Field(default_factory=list, max_length=30)
    additionalFactsNeeded: List[str] = Field(default_factory=list, max_length=30)
    relatedJudgmentChunkIds: List[str] = Field(default_factory=list, max_length=20)


class JudgmentAssessment(StrictModel):
    chunkId: str = Field(..., min_length=1, max_length=300)
    principle: str = Field(..., min_length=1, max_length=1500)
    relevance: str = Field(..., min_length=1, max_length=1500)


ProsecutionAnalysisOutput.model_rebuild()


class DefenceAnalysisOutput(StrictModel):
    defences: List[PotentialDefence] = Field(default_factory=list, max_length=20)
    judgments: List[JudgmentAssessment] = Field(default_factory=list, max_length=20)
    summary: str = Field(..., min_length=1, max_length=3000)
    uncertainties: List[str] = Field(default_factory=list, max_length=30)
