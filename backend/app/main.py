import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import example, survey, missions, activities, receipts, shopping, impact

app = FastAPI(title="GreenQuest API")

# Extra allowed origins (comma-separated) for a deployed frontend, e.g. FRONTEND_ORIGINS=https://greenquest.vercel.app
origins = [
    "http://localhost:3000",
    "http://localhost:8000",
] + [o.strip() for o in os.getenv("FRONTEND_ORIGINS", "").split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(example.router)
app.include_router(survey.router)
app.include_router(missions.router)
app.include_router(activities.router)
app.include_router(receipts.router)
app.include_router(shopping.router)
app.include_router(impact.router)

@app.get("/")
def read_root():
    return {"message": "Hello from FastAPI backend!"}
