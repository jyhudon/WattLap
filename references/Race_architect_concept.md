
# this is the original concept but it has be tweaked significately in the code to make it work. 

# Here is the Python algorithm and the resulting JSON that generates a fully time-ordered sequential timeline (start/end times for every event, gap, climb, and cobble) perfectly scaled down to a specific target duration (e.g., 90 minutes).

## Scaling Rules Applied
Perfect Continuity: The timeline starts at 0.0 and ends exactly at the target_duration_min (90.0).

Fixed Events: The "Neutral start" remains strictly at 10 minutes.

Minimum Effort Clamp: Climbs and cobbles are scaled linearly based on the global multiplier, but they will never be shorter than 45 seconds (0.75 minutes) to ensure proper training strain.

Proportional Gaps: All recovery gaps between efforts are mathematically scaled down from the original km/h-based blueprint to exactly absorb the remaining time.
# example of code to generate a 90min scaled down version of Tour of Flanders


import json

def generate_scaled_timeline(race_config, target_duration=90.0, min_effort_min=0.75):
    # 1. Flatten into a strict chronological sequence
    items = []
    for s in race_config["sectors"]:
        for c in s.get("climbs", []):
            items.append({"type": "climb", "sector": s["id"], **c})
        for c in s.get("cobbles", []):
            items.append({"type": "cobble", "sector": s["id"], **c})
    items.sort(key=lambda x: x["km"]) # Order by race KM marker

    # Calculate original gap before the first obstacle
    # Assume 44kph = 0.733 km/min
    first_km = items[0]["km"]
    first_gap_base = (first_km / (44.0 / 60.0)) - 10.0

    # Build base chronological sequence
    sequence = [{"type": "event", "name": "Neutral start", "base_dur": 10.0, "is_fixed": True}]
    sequence.append({"type": "gap", "name": "Approach Gap", "base_dur": first_gap_base, "is_fixed": False})

    for item in items:
        # Use midpoint of the range for chronological calculations
        mid_dur = sum(item["duration_range_min"])/2.0
        sequence.append({
            "type": item["type"],
            "name": item["name"],
            "base_dur": mid_dur,
            "base_range": item["duration_range_min"],
            "is_fixed": False,
            "sector": item["sector"]
        })
        # Insert recovery gap using real-world minutes to next obstacle
        sequence.append({
            "type": "gap",
            "name": f"Gap after {item['name']}",
            "base_dur": item["gap_to_next_min"],
            "is_fixed": False
        })

    # 2. Scale elements
    fixed_time = sum(x["base_dur"] for x in sequence if x["is_fixed"])
    g_scale = target_duration / race_config["total_duration_min"]
    
    efforts_scaled_time = 0.0
    for x in sequence:
        if not x["is_fixed"] and x["type"] in ["climb", "cobble"]:
            # Clamp down scaled effort to 45s minimum
            scaled_dur = max(x["base_dur"] * g_scale, min_effort_min)
            x["scaled_dur"] = scaled_dur
            x["scaled_range"] = [max(v * g_scale, min_effort_min) for v in x["base_range"]]
            efforts_scaled_time += scaled_dur
        elif x["is_fixed"]:
            x["scaled_dur"] = x["base_dur"]

    # 3. Distribute remaining time exclusively into the gaps proportionally
    remaining_time = target_duration - fixed_time - efforts_scaled_time
    base_gaps_total = sum(x["base_dur"] for x in sequence if x["type"] == "gap")
    
    for x in sequence:
        if x["type"] == "gap":
            x["scaled_dur"] = (x["base_dur"] / base_gaps_total) * remaining_time

    # 4. Compile the final timed timeline
    current_time = 0.0
    timeline = []

    for x in sequence:
        start_t = current_time
        end_t = current_time + x["scaled_dur"]
        
        item_out = {
            "start_time_min": round(start_t, 2),
            "end_time_min": round(end_t, 2),
            "duration_min": round(x["scaled_dur"], 2),
            "type": x["type"],
            "name": x["name"]
        }
        
        if x["type"] in ["climb", "cobble"]:
            item_out["duration_range_scaled_min"] = [round(v, 2) for v in x["scaled_range"]]
            item_out["sector_id"] = x["sector"]
            
        timeline.append(item_out)
        current_time = end_t

    return timeline

# The resulting scaled down race blueprint
JSON Output (90-Minute Example)
When embedded back into your final app blueprint/database, this acts as the exact architectural skeleton for generating ERG/workout power segments.

json
{
  "template_name": "Scaled Flanders Timeline",
  "target_duration_min": 90.0,
  "timeline": [
    {
      "start_time_min": 0.0,
      "end_time_min": 10.0,
      "duration_min": 10.0,
      "type": "event",
      "name": "Neutral start"
    },
    {
      "start_time_min": 10.0,
      "end_time_min": 34.41,
      "duration_min": 24.41,
      "type": "gap",
      "name": "Approach Gap"
    },
    {
      "start_time_min": 34.41,
      "end_time_min": 35.49,
      "duration_min": 1.08,
      "type": "cobble",
      "name": "Lippenhovestraat",
      "duration_range_scaled_min": [0.96, 1.2],
      "sector_id": 1
    },
    {
      "start_time_min": 35.49,
      "end_time_min": 35.58,
      "duration_min": 0.09,
      "type": "gap",
      "name": "Gap after Lippenhovestraat"
    },
    {
      "start_time_min": 35.58,
      "end_time_min": 37.14,
      "duration_min": 1.56,
      "type": "cobble",
      "name": "Paddestraat",
      "duration_range_scaled_min": [1.44, 1.68],
      "sector_id": 1
    },
    {
      "start_time_min": 37.14,
      "end_time_min": 44.54,
      "duration_min": 7.4,
      "type": "gap",
      "name": "Gap after Paddestraat"
    },
    {
      "start_time_min": 44.54,
      "end_time_min": 45.5,
      "duration_min": 0.96,
      "type": "climb",
      "name": "Oude Kwaremont (1st)",
      "duration_range_scaled_min": [0.84, 1.08],
      "sector_id": 2
    },
    {
      "start_time_min": 45.5,
      "end_time_min": 49.02,
      "duration_min": 3.52,
      "type": "gap",
      "name": "Gap after Oude Kwaremont (1st)"
    },
    {
      "start_time_min": 49.02,
      "end_time_min": 49.77,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Eikenberg",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 2
    },
    {
      "start_time_min": 49.77,
      "end_time_min": 49.85,
      "duration_min": 0.08,
      "type": "gap",
      "name": "Gap after Eikenberg"
    },
    {
      "start_time_min": 49.85,
      "end_time_min": 50.63,
      "duration_min": 0.78,
      "type": "cobble",
      "name": "Holleweg",
      "duration_range_scaled_min": [0.75, 0.84],
      "sector_id": 2
    },
    {
      "start_time_min": 50.63,
      "end_time_min": 51.01,
      "duration_min": 0.38,
      "type": "gap",
      "name": "Gap after Holleweg"
    },
    {
      "start_time_min": 51.01,
      "end_time_min": 51.76,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Wolvenberg",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 2
    },
    {
      "start_time_min": 51.76,
      "end_time_min": 52.51,
      "duration_min": 0.75,
      "type": "gap",
      "name": "Gap after Wolvenberg"
    },
    {
      "start_time_min": 52.51,
      "end_time_min": 54.07,
      "duration_min": 1.56,
      "type": "cobble",
      "name": "Kerkgate",
      "duration_range_scaled_min": [1.44, 1.68],
      "sector_id": 3
    },
    {
      "start_time_min": 54.07,
      "end_time_min": 54.16,
      "duration_min": 0.09,
      "type": "gap",
      "name": "Gap after Kerkgate"
    },
    {
      "start_time_min": 54.16,
      "end_time_min": 54.91,
      "duration_min": 0.75,
      "type": "cobble",
      "name": "Jagerij",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 3
    },
    {
      "start_time_min": 54.91,
      "end_time_min": 56.23,
      "duration_min": 1.32,
      "type": "gap",
      "name": "Gap after Jagerij"
    },
    {
      "start_time_min": 56.23,
      "end_time_min": 56.98,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Molenberg",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 3
    },
    {
      "start_time_min": 56.98,
      "end_time_min": 57.89,
      "duration_min": 0.9,
      "type": "gap",
      "name": "Gap after Molenberg"
    },
    {
      "start_time_min": 57.89,
      "end_time_min": 58.64,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Marlboroughstraat",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 3
    },
    {
      "start_time_min": 58.64,
      "end_time_min": 59.43,
      "duration_min": 0.79,
      "type": "gap",
      "name": "Gap after Marlboroughstraat"
    },
    {
      "start_time_min": 59.43,
      "end_time_min": 60.18,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Berendries",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 3
    },
    {
      "start_time_min": 60.18,
      "end_time_min": 62.13,
      "duration_min": 1.96,
      "type": "gap",
      "name": "Gap after Berendries"
    },
    {
      "start_time_min": 62.13,
      "end_time_min": 62.88,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Valkenberg",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 3
    },
    {
      "start_time_min": 62.88,
      "end_time_min": 65.95,
      "duration_min": 3.07,
      "type": "gap",
      "name": "Gap after Valkenberg"
    },
    {
      "start_time_min": 65.95,
      "end_time_min": 66.7,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Berg Ten Houte",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 4
    },
    {
      "start_time_min": 66.7,
      "end_time_min": 68.87,
      "duration_min": 2.17,
      "type": "gap",
      "name": "Gap after Berg Ten Houte"
    },
    {
      "start_time_min": 68.87,
      "end_time_min": 70.01,
      "duration_min": 1.14,
      "type": "climb",
      "name": "Nieuwe Kruisberg/Hotond",
      "duration_range_scaled_min": [1.08, 1.2],
      "sector_id": 4
    },
    {
      "start_time_min": 70.01,
      "end_time_min": 71.84,
      "duration_min": 1.83,
      "type": "gap",
      "name": "Gap after Nieuwe Kruisberg/Hotond"
    },
    {
      "start_time_min": 71.84,
      "end_time_min": 72.59,
      "duration_min": 0.76,
      "type": "climb",
      "name": "Oude Kwaremont (2nd)",
      "duration_range_scaled_min": [0.75, 0.84],
      "sector_id": 5
    },
    {
      "start_time_min": 72.59,
      "end_time_min": 72.93,
      "duration_min": 0.34,
      "type": "gap",
      "name": "Gap after Oude Kwaremont (2nd)"
    },
    {
      "start_time_min": 72.93,
      "end_time_min": 73.68,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Paterberg (1st)",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 5
    },
    {
      "start_time_min": 73.68,
      "end_time_min": 75.21,
      "duration_min": 1.53,
      "type": "gap",
      "name": "Gap after Paterberg (1st)"
    },
    {
      "start_time_min": 75.21,
      "end_time_min": 75.96,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Koppenberg",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 5
    },
    {
      "start_time_min": 75.96,
      "end_time_min": 76.86,
      "duration_min": 0.9,
      "type": "gap",
      "name": "Gap after Koppenberg"
    },
    {
      "start_time_min": 76.86,
      "end_time_min": 77.61,
      "duration_min": 0.75,
      "type": "cobble",
      "name": "Mariaborrestraat",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 5
    },
    {
      "start_time_min": 77.61,
      "end_time_min": 78.65,
      "duration_min": 1.04,
      "type": "gap",
      "name": "Gap after Mariaborrestraat"
    },
    {
      "start_time_min": 78.65,
      "end_time_min": 79.4,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Taaienberg",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 5
    },
    {
      "start_time_min": 79.4,
      "end_time_min": 81.9,
      "duration_min": 2.5,
      "type": "gap",
      "name": "Gap after Taaienberg"
    },
    {
      "start_time_min": 81.9,
      "end_time_min": 83.04,
      "duration_min": 1.14,
      "type": "climb",
      "name": "Oude Kruisberg/Hotond",
      "duration_range_scaled_min": [1.08, 1.2],
      "sector_id": 5
    },
    {
      "start_time_min": 83.04,
      "end_time_min": 84.87,
      "duration_min": 1.83,
      "type": "gap",
      "name": "Gap after Oude Kruisberg/Hotond"
    },
    {
      "start_time_min": 84.87,
      "end_time_min": 85.62,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Oude Kwaremont (3rd)",
      "duration_range_scaled_min": [0.75, 0.77],
      "sector_id": 6
    },
    {
      "start_time_min": 85.62,
      "end_time_min": 85.95,
      "duration_min": 0.34,
      "type": "gap",
      "name": "Gap after Oude Kwaremont (3rd)"
    },
    {
      "start_time_min": 85.95,
      "end_time_min": 86.7,
      "duration_min": 0.75,
      "type": "climb",
      "name": "Paterberg (2nd)",
      "duration_range_scaled_min": [0.75, 0.75],
      "sector_id": 6
    },
    {
      "start_time_min": 86.7,
      "end_time_min": 90.0,
      "duration_min": 3.3,
      "type": "gap",
      "name": "Gap after Paterberg (2nd)"
    }
  ]
}