from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_and_model_loaded():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["modelLoaded"] is True
    assert "modelMetadata" in body


def test_rank_buyers_prioritizes_compatible_buyer():
    payload = {
        "product": {
            "productId": "prod-wheat-1",
            "cropName": "Organic Sharbati Wheat",
            "category": "Grains & Cereals",
            "qualityGrade": "Grade A (Premium)",
            "quantityQuintals": 50,
            "pricePerUnitQuintal": 3100,
            "state": "Gujarat",
            "district": "Mehsana",
            "village": "Kadi",
        },
        "candidates": [
            {
                "buyerId": "buyer-best",
                "businessName": "Gujarat Grain Mills",
                "businessType": "Wholesale Distributor",
                "state": "Gujarat",
                "district": "Mehsana",
                "isVerified": True,
                "preferences": {
                    "preferredCategories": ["Grains & Cereals"],
                    "preferredCrops": ["Organic Wheat", "Sharbati Wheat"],
                    "preferredGrades": ["Grade A (Premium)"],
                    "minQuantityQuintals": 20,
                    "maxQuantityQuintals": 100,
                    "maxPricePerQuintal": 3400,
                    "preferredStates": ["Gujarat"],
                    "maxDistanceKm": 300,
                    "isActivelySourcing": True,
                },
                "geo": {"distanceKm": 25.0, "sameDistrict": True, "sameState": True},
                "history": {"totalOrders": 8, "completedOrders": 7, "categoryOrdersCount": 5},
            },
            {
                "buyerId": "buyer-mismatch",
                "businessName": "Chennai Spice Traders",
                "businessType": "Retail Supermarket Chain",
                "state": "Tamil Nadu",
                "district": "Chennai",
                "isVerified": False,
                "preferences": {
                    "preferredCategories": ["Spices & Condiments"],
                    "preferredCrops": ["Turmeric"],
                    "preferredGrades": ["Grade B (Standard)"],
                    "minQuantityQuintals": 1,
                    "maxQuantityQuintals": 5,
                    "maxPricePerQuintal": 1500,
                    "preferredStates": ["Tamil Nadu"],
                    "maxDistanceKm": 150,
                    "isActivelySourcing": True,
                },
                "geo": {"distanceKm": 1650.0, "sameDistrict": False, "sameState": False},
                "history": {"totalOrders": 3, "completedOrders": 0, "rejectedOrCancelledOrders": 3},
            },
        ],
        "topK": 10,
    }

    res = client.post("/api/v1/match/buyers", json=payload)
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert len(body["matches"]) == 2
    top_match = body["matches"][0]
    low_match = body["matches"][1]
    assert top_match["buyerId"] == "buyer-best"
    assert top_match["matchScore"] > low_match["matchScore"]
    assert top_match["matchScore"] >= 75.0
    assert len(top_match["matchReasons"]) > 0


def test_rank_products_for_buyer():
    payload = {
        "buyer": {
            "buyerId": "buyer-1",
            "businessName": "Apex Fresh Foods",
            "state": "Maharashtra",
            "district": "Mumbai Suburban",
            "isVerified": True,
            "preferences": {
                "preferredCategories": ["Pulses & Lentils"],
                "preferredCrops": ["Toor Dal"],
                "preferredGrades": ["Grade A (Premium)"],
                "minQuantityQuintals": 10,
                "maxQuantityQuintals": 80,
                "maxPricePerQuintal": 7500,
                "isActivelySourcing": True,
            },
            "history": {"totalOrders": 4, "completedOrders": 3, "categoryOrdersCount": 2},
        },
        "products": [
            {
                "product": {
                    "productId": "p1",
                    "cropName": "Organic Toor Dal",
                    "category": "Pulses & Lentils",
                    "qualityGrade": "Grade A (Premium)",
                    "quantityQuintals": 30,
                    "pricePerUnitQuintal": 6800,
                    "state": "Maharashtra",
                    "district": "Nashik",
                },
                "farmerName": "Kavita",
                "geo": {"distanceKm": 165, "sameDistrict": False, "sameState": True},
            },
            {
                "product": {
                    "productId": "p2",
                    "cropName": "Raw Cotton",
                    "category": "Cash Crops",
                    "qualityGrade": "Grade C (Fair/Processing)",
                    "quantityQuintals": 200,
                    "pricePerUnitQuintal": 9000,
                    "state": "Punjab",
                    "district": "Ludhiana",
                },
                "farmerName": "Sukhbir",
                "geo": {"distanceKm": 1500, "sameDistrict": False, "sameState": False},
            },
        ],
        "topK": 5,
    }

    res = client.post("/api/v1/match/products", json=payload)
    assert res.status_code == 200
    matches = res.json()["matches"]
    assert matches[0]["productId"] == "p1"
    assert matches[0]["matchScore"] > matches[1]["matchScore"]


def test_retrain_endpoint():
    res = client.post("/api/v1/model/retrain", json={"interactions": []})
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["metadata"]["validationAccuracy"] > 0.85
