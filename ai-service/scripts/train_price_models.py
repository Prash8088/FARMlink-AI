"""
CLI entrypoint to run FARMlink AI V6.0 dataset validation + chronological price model training.
"""

from pathlib import Path
import sys

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.services.price_trainer import train_and_evaluate_price_models  # noqa: E402


def main():
    print("\n============================================================")
    print(" FARMlink AI V6.0 - Crop Price Prediction Model Training")
    print("============================================================")
    meta = train_and_evaluate_price_models()

    print(f"\nModel Version: {meta['modelVersion']}")
    print(f"Selected Model: {meta['algorithm']}")
    print(f"Training Duration: {meta['trainingDurationSeconds']}s")
    print(f"Samples -> Train: {meta['sampleCounts']['trainSamples']:,} | Val: {meta['sampleCounts']['valSamples']:,} | Test: {meta['sampleCounts']['testSamples']:,}")
    print("\nOverall Test Metrics vs Naive Baseline:")
    print("  Selected Model:", meta["overallMetrics"]["selectedModelTest"])
    print("  Naive LastObs :", meta["overallMetrics"]["naiveBaselineTest"])
    print("  80% Interval Empirical Test Coverage:", f"{meta['overallMetrics']['testInterval80CoveragePct']}%")

    print("\nPer-Crop Test Metrics:")
    for crop, cmeta in meta["cropMetrics"].items():
        print(f"  {crop:6s} -> Model={cmeta['testMetrics']} | Naive={cmeta['naiveBaselineTest']} | Cov={cmeta['testIntervalCoveragePct']}%")

    print("\nSupported Forecast Horizons:")
    for step, hmeta in meta["supportedHorizons"].items():
        print(f"  Step {step} ({hmeta['nominalDays']}d): supported={hmeta['supported']} | Test={hmeta['testMetrics']} | Naive={hmeta['naiveTestMetrics']}")


if __name__ == "__main__":
    main()
