# CanopyQuest pitch (under 3 minutes)

## Opening line (15 s)
"Canadians emit about 17 tonnes of CO2e each, nearly three times the world average, and transportation is 22% of national emissions. Daily trips are where a student can actually cut that. CanopyQuest turns those trips into a game your whole neighbourhood plays."

## Live demo, 90 seconds
Before you start: run `python backend/seed.py` so the demo data is fresh, open http://localhost:5000, user = **Alex Chen (sample)**, have the printed `sample_receipts/sample_receipts.pdf` page 2 (GO Transit) next to the webcam.

1. **Map (15 s).** Open the **Neighbourhood** tab. "Six Oakville zones, coloured by Green Index. My zone, Glen Abbey, has the thick outline." Then back to **Dashboard**.
2. **One tap (20 s).** Distance is already 6 km. Tap **Bus**. "Bus to school, 6 km: 0.58 kg CO2e avoided compared with driving, estimated from cited factors."
3. **Streak and badge (10 s).** The pop-up says **Car-Free Week**: the streak went from 4 to 5 days. Zone 3's Green Index goes up.
4. **Webcam scan, the wow moment (25 s).** Click **Start camera**, hold up the GO Transit receipt, click **Scan**. "OpenCV cleans the image, Tesseract reads it, and the app finds GO Transit and 34 km. I confirm, and it logs." The **5 kg Club** badge unlocks. "The photo is never saved."
5. **Team board (20 s).** The banner and the Neighbourhood tab show the zone race: "Zone 3 now leads Zone 1 this week." Drag the what-if slider: "If 20% more bus trips were taken, the week's total rises by this much." Optionally click **Load 3D view**.

Fallbacks: if the camera fails, use **Upload photo** with `sample_receipts/2_go_train.png`; if OCR misreads, choose the habit in the confirm box (it was built for that). If Wi-Fi fails, everything still runs; only the street-map background tiles disappear.

## Close (30 s)
- **Honest numbers:** every factor lives in `data/factors.csv` with a source or the label "team estimate"; open **Sources** to show it. Same input, same output, labelled "estimated".
- **Scales:** swap `data/zones.geojson` and the factors file to run it in any city.
- **Next step:** a school-versus-school car-free challenge.

## Judge Q&A cheat sheet
| Question | Answer |
|---|---|
| Where does the car number come from? | IEA: new Canadian light-duty vehicles averaged 8.6 L/100 km (2019) x NRCan 2.29 kg CO2 per litre of gasoline = 0.197 kg/km. |
| Bus factor? | 0.10 kg per passenger-km is a team estimate; we found no Oakville Transit figure. It is labelled in the app. |
| GO Train? | 0.093 kg per passenger-km, Railway Association of Canada 2024 report (intercity passenger rail, 2022), the closest cited factor. |
| Tree numbers? | Canopy % by land use from Oakville's 2006 urban forest study; cooling 0.3 °C per 10% canopy (WRI); rain 66 L per m² of canopy (Selbig et al. 2022, a US study). |
| Privacy? | Receipt images are processed in memory and never stored; only the confirmed habit is saved. |
| Tests? | `pytest backend/tests`: calculator, API, badges, scan, export and what-if. |

## Sources slide
- ECCC, National Inventory Report 2026 summary (685 Mt, 17 t per person, 2024)
- ECCC, Global and national GHG emissions indicators (world 6.17 t; transport 22%)
- NRCan, Auto$mart factsheet 6 (2.29 kg CO2 per litre)
- IEA, Fuel economy in Canada (8.6 Lge/100 km, 2019)
- Railway Association of Canada, Locomotive Emissions Monitoring Report 2024
- Town of Oakville, urban forest (UFORE) study 2006; Growing green (30% now, 40% target)
- World Resources Institute (2026), tree cooling meta-analysis
- Selbig et al. 2022, USGS, street tree canopy stormwater study
