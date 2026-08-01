from fastapi import FastAPI, APIRouter, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.responses import Response
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
from enum import Enum
import requests

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Object Storage configuration
STORAGE_URL = "https://integrations.emergentagent.com/objstore/api/v1/storage"
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY")
APP_NAME = "fiscus"
storage_key = None

def init_storage():
    """Initialize storage and get session key"""
    global storage_key
    if storage_key:
        return storage_key
    if not EMERGENT_KEY:
        logging.warning("EMERGENT_LLM_KEY not set, file uploads will not work")
        return None
    try:
        resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_KEY}, timeout=30)
        resp.raise_for_status()
        storage_key = resp.json()["storage_key"]
        logging.info("Storage initialized successfully")
        return storage_key
    except Exception as e:
        logging.error(f"Storage init failed: {e}")
        return None

def put_object(path: str, data: bytes, content_type: str) -> dict:
    """Upload file to storage"""
    key = init_storage()
    if not key:
        raise Exception("Storage not initialized")
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data, timeout=120
    )
    resp.raise_for_status()
    return resp.json()

def get_object(path: str) -> tuple:
    """Download file from storage"""
    key = init_storage()
    if not key:
        raise Exception("Storage not initialized")
    resp = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key}, timeout=60
    )
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Enums
class TransactionType(str, Enum):
    INCOME = "income"
    EXPENSE = "expense"

class RecurrenceFrequency(str, Enum):
    DAILY = "daily"
    WEEKLY = "weekly"
    MONTHLY = "monthly"
    YEARLY = "yearly"

class DebtType(str, Enum):
    EMPRUNT = "emprunt"  # J'ai emprunté (je dois rembourser)
    PRET = "pret"  # J'ai prêté (on me doit)

class AccountType(str, Enum):
    CREDIT = "credit"  # Carte de crédit
    BANQUE = "banque"
    COMPTANT = "comptant"  # Cash / Comptant

class ProjectCategory(str, Enum):
    ACHAT = "achat"
    CONSTRUCTION = "construction"
    RENOVATION = "renovation"
    VOYAGE = "voyage"
    EDUCATION = "education"
    MARIAGE = "mariage"
    SANTE = "sante"
    VEHICULE = "vehicule"
    AUTRE = "autre"

class ProjectStatus(str, Enum):
    PLANIFIE = "planifie"
    EN_COURS = "en_cours"
    TERMINE = "termine"
    ANNULE = "annule"

# Models - Projets
class ProjectExpenseBase(BaseModel):
    description: str
    amount: float
    date: str
    is_paid: bool = False
    notes: Optional[str] = None

class ProjectExpense(ProjectExpenseBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    project_id: str
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class ProjectBase(BaseModel):
    name: str
    description: Optional[str] = None
    category: ProjectCategory
    budget: float = 0
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    status: ProjectStatus = ProjectStatus.PLANIFIE
    notes: Optional[str] = None

class Project(ProjectBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    total_spent: float = 0

class ProjectCreate(ProjectBase):
    pass

# Models - Transferts entre comptes
class TransferBase(BaseModel):
    from_account_id: str
    to_account_id: str
    amount: float
    date: str
    description: Optional[str] = None

class Transfer(TransferBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

# Models - Emprunts/Dettes
class DebtBase(BaseModel):
    person_name: str
    description: str
    amount: float
    debt_type: DebtType
    date: str
    due_date: Optional[str] = None
    is_settled: bool = False
    notes: Optional[str] = None

class Debt(DebtBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    amount_paid: float = 0

class DebtCreate(DebtBase):
    pass

# Models - Comptes (Banque, Crédit & Comptant)
class AccountBase(BaseModel):
    name: str
    account_type: AccountType
    account_number: Optional[str] = None
    initial_balance: float = 0

class Account(AccountBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    current_balance: float = 0

class AccountCreate(AccountBase):
    pass

class AccountMovementBase(BaseModel):
    account_id: str
    description: str
    amount: float
    movement_type: TransactionType  # income = dépôt, expense = retrait
    date: str
    notes: Optional[str] = None

class AccountMovement(AccountMovementBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

# Models
class CategoryBase(BaseModel):
    name: str
    type: TransactionType
    color: str = "#2E5C44"
    icon: str = "tag"

class Category(CategoryBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class CategoryCreate(CategoryBase):
    pass

class TransactionBase(BaseModel):
    description: str
    amount: float
    type: TransactionType
    category_id: str
    date: str  # ISO format date
    is_paid: bool = False
    notes: Optional[str] = None
    wallet_source: Optional[str] = None  # Optional link to account (banque/credit/comptant)

class Transaction(TransactionBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class TransactionCreate(TransactionBase):
    pass

class TransactionUpdate(BaseModel):
    description: Optional[str] = None
    amount: Optional[float] = None
    type: Optional[TransactionType] = None
    category_id: Optional[str] = None
    date: Optional[str] = None
    is_paid: Optional[bool] = None
    notes: Optional[str] = None
    wallet_source: Optional[str] = None

# Models - Repayments (remboursements)
class RepaymentBase(BaseModel):
    amount: float
    date: str
    notes: Optional[str] = None

class Repayment(RepaymentBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    debt_id: str
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class RecurringTransactionBase(BaseModel):
    description: str
    amount: float
    type: TransactionType
    category_id: str
    frequency: RecurrenceFrequency
    start_date: str
    end_date: Optional[str] = None
    is_active: bool = True
    next_due_date: Optional[str] = None

class RecurringTransaction(RecurringTransactionBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class RecurringTransactionCreate(RecurringTransactionBase):
    pass

class Alert(BaseModel):
    id: str
    transaction_id: str
    description: str
    amount: float
    type: TransactionType
    due_date: str
    days_until_due: int
    is_recurring: bool = False

class DashboardStats(BaseModel):
    total_income: float
    total_expenses: float
    balance: float
    income_by_category: List[dict]
    expenses_by_category: List[dict]
    recent_transactions: List[dict]
    daily_summary: List[dict]

# Models - User Settings (Profil & Paramètres)
class UserProfile(BaseModel):
    name: str = "Utilisateur"
    photo_url: Optional[str] = None
    
class ReminderSettings(BaseModel):
    enabled: bool = True
    days_before: List[int] = [10, 5, 3, 1]  # Rappels 10, 5, 3 jours avant et la veille

class AppSettings(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = "user_settings"
    profile: UserProfile = Field(default_factory=UserProfile)
    reminders: ReminderSettings = Field(default_factory=ReminderSettings)
    currency: str = "CAD"
    language: str = "fr"
    theme: str = "light"
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class AppSettingsUpdate(BaseModel):
    profile: Optional[UserProfile] = None
    reminders: Optional[ReminderSettings] = None
    currency: Optional[str] = None
    language: Optional[str] = None
    theme: Optional[str] = None

# Models - Todos / Notes (À FAIRE)
class TodoPriority(str, Enum):
    low = "low"
    medium = "medium"
    high = "high"

class TodoType(str, Enum):
    note = "note"
    task = "task"
    memo = "memo"
    number = "number"

class TodoBase(BaseModel):
    title: str
    content: Optional[str] = None
    todo_type: TodoType = TodoType.task
    priority: TodoPriority = TodoPriority.medium
    is_completed: bool = False
    due_date: Optional[str] = None
    number_value: Optional[float] = None  # Pour les chiffres à mémoriser

class Todo(TodoBase):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class TodoCreate(TodoBase):
    pass

class TodoUpdate(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    todo_type: Optional[TodoType] = None
    priority: Optional[TodoPriority] = None
    is_completed: Optional[bool] = None
    due_date: Optional[str] = None
    number_value: Optional[float] = None

# Models - Mes Courses (Shopping folders with receipt scanning)
class ShoppingItem(BaseModel):
    name: str
    quantity: Optional[int] = 1
    unit_price: Optional[float] = None
    total_price: float
    category: str = "Autre"

class ShoppingReceipt(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    folder_id: str
    image_url: str
    store_name: Optional[str] = None
    date: str = Field(default_factory=lambda: datetime.now(timezone.utc).date().isoformat())
    items: List[ShoppingItem] = []
    total: float = 0
    is_processed: bool = False
    raw_text: Optional[str] = None
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class ShoppingFolder(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: Optional[str] = None
    color: str = "#3B82F6"
    icon: str = "shopping-cart"
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class ShoppingFolderCreate(BaseModel):
    name: str
    description: Optional[str] = None
    color: str = "#3B82F6"
    icon: str = "shopping-cart"

class ShoppingFolderUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None

# Root endpoint
@api_router.get("/")
async def root():
    return {"message": "Fiscus API - Gestion de finances personnelles"}

# Categories endpoints
@api_router.post("/categories", response_model=Category)
async def create_category(category: CategoryCreate):
    category_obj = Category(**category.model_dump())
    doc = category_obj.model_dump()
    await db.categories.insert_one(doc)
    return category_obj

@api_router.get("/categories", response_model=List[Category])
async def get_categories():
    categories = await db.categories.find({}, {"_id": 0}).to_list(100)
    return categories

@api_router.get("/categories/{category_id}", response_model=Category)
async def get_category(category_id: str):
    category = await db.categories.find_one({"id": category_id}, {"_id": 0})
    if not category:
        raise HTTPException(status_code=404, detail="Catégorie non trouvée")
    return category

@api_router.put("/categories/{category_id}", response_model=Category)
async def update_category(category_id: str, category: CategoryCreate):
    existing = await db.categories.find_one({"id": category_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Catégorie non trouvée")
    
    update_data = category.model_dump()
    await db.categories.update_one({"id": category_id}, {"$set": update_data})
    updated = await db.categories.find_one({"id": category_id}, {"_id": 0})
    return updated

@api_router.delete("/categories/{category_id}")
async def delete_category(category_id: str):
    result = await db.categories.delete_one({"id": category_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Catégorie non trouvée")
    return {"message": "Catégorie supprimée"}

# Transactions endpoints
@api_router.post("/transactions", response_model=Transaction)
async def create_transaction(transaction: TransactionCreate):
    transaction_obj = Transaction(**transaction.model_dump())
    doc = transaction_obj.model_dump()
    await db.transactions.insert_one(doc)
    return transaction_obj

@api_router.get("/transactions", response_model=List[Transaction])
async def get_transactions(
    date: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    type: Optional[TransactionType] = None,
    category_id: Optional[str] = None,
    is_paid: Optional[bool] = None
):
    query = {}
    
    if date:
        query["date"] = date
    elif start_date and end_date:
        query["date"] = {"$gte": start_date, "$lte": end_date}
    elif start_date:
        query["date"] = {"$gte": start_date}
    elif end_date:
        query["date"] = {"$lte": end_date}
    
    if type:
        query["type"] = type
    if category_id:
        query["category_id"] = category_id
    if is_paid is not None:
        query["is_paid"] = is_paid
    
    transactions = await db.transactions.find(query, {"_id": 0}).sort("date", -1).to_list(1000)
    return transactions

@api_router.get("/transactions/{transaction_id}", response_model=Transaction)
async def get_transaction(transaction_id: str):
    transaction = await db.transactions.find_one({"id": transaction_id}, {"_id": 0})
    if not transaction:
        raise HTTPException(status_code=404, detail="Transaction non trouvée")
    return transaction

@api_router.put("/transactions/{transaction_id}", response_model=Transaction)
async def update_transaction(transaction_id: str, transaction: TransactionUpdate):
    existing = await db.transactions.find_one({"id": transaction_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Transaction non trouvée")
    
    update_data = {k: v for k, v in transaction.model_dump().items() if v is not None}
    if update_data:
        await db.transactions.update_one({"id": transaction_id}, {"$set": update_data})
    
    updated = await db.transactions.find_one({"id": transaction_id}, {"_id": 0})
    return updated

@api_router.patch("/transactions/{transaction_id}/toggle-paid", response_model=Transaction)
async def toggle_transaction_paid(transaction_id: str):
    existing = await db.transactions.find_one({"id": transaction_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Transaction non trouvée")
    
    new_status = not existing.get("is_paid", False)
    await db.transactions.update_one({"id": transaction_id}, {"$set": {"is_paid": new_status}})
    
    updated = await db.transactions.find_one({"id": transaction_id}, {"_id": 0})
    return updated

@api_router.delete("/transactions/{transaction_id}")
async def delete_transaction(transaction_id: str):
    result = await db.transactions.delete_one({"id": transaction_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Transaction non trouvée")
    return {"message": "Transaction supprimée"}

# Recurring transactions endpoints
@api_router.post("/recurring", response_model=RecurringTransaction)
async def create_recurring_transaction(recurring: RecurringTransactionCreate):
    recurring_data = recurring.model_dump()
    if not recurring_data.get("next_due_date"):
        recurring_data["next_due_date"] = recurring_data["start_date"]
    
    recurring_obj = RecurringTransaction(**recurring_data)
    doc = recurring_obj.model_dump()
    await db.recurring_transactions.insert_one(doc)
    return recurring_obj

@api_router.get("/recurring", response_model=List[RecurringTransaction])
async def get_recurring_transactions():
    recurring = await db.recurring_transactions.find({}, {"_id": 0}).to_list(100)
    return recurring

@api_router.get("/recurring/{recurring_id}", response_model=RecurringTransaction)
async def get_recurring_transaction(recurring_id: str):
    recurring = await db.recurring_transactions.find_one({"id": recurring_id}, {"_id": 0})
    if not recurring:
        raise HTTPException(status_code=404, detail="Transaction récurrente non trouvée")
    return recurring

@api_router.put("/recurring/{recurring_id}", response_model=RecurringTransaction)
async def update_recurring_transaction(recurring_id: str, recurring: RecurringTransactionCreate):
    existing = await db.recurring_transactions.find_one({"id": recurring_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Transaction récurrente non trouvée")
    
    update_data = recurring.model_dump()
    await db.recurring_transactions.update_one({"id": recurring_id}, {"$set": update_data})
    updated = await db.recurring_transactions.find_one({"id": recurring_id}, {"_id": 0})
    return updated

@api_router.delete("/recurring/{recurring_id}")
async def delete_recurring_transaction(recurring_id: str):
    result = await db.recurring_transactions.delete_one({"id": recurring_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Transaction récurrente non trouvée")
    return {"message": "Transaction récurrente supprimée"}

@api_router.post("/recurring/{recurring_id}/generate")
async def generate_recurring_transaction(recurring_id: str):
    recurring = await db.recurring_transactions.find_one({"id": recurring_id}, {"_id": 0})
    if not recurring:
        raise HTTPException(status_code=404, detail="Transaction récurrente non trouvée")
    
    # Create transaction from recurring
    transaction_data = {
        "description": recurring["description"],
        "amount": recurring["amount"],
        "type": recurring["type"],
        "category_id": recurring["category_id"],
        "date": recurring["next_due_date"],
        "is_paid": False,
        "notes": f"Généré automatiquement depuis: {recurring['description']}"
    }
    
    transaction_obj = Transaction(**transaction_data)
    doc = transaction_obj.model_dump()
    await db.transactions.insert_one(doc)
    
    # Update next due date
    next_date = datetime.fromisoformat(recurring["next_due_date"])
    frequency = recurring["frequency"]
    
    if frequency == "daily":
        next_date += timedelta(days=1)
    elif frequency == "weekly":
        next_date += timedelta(weeks=1)
    elif frequency == "monthly":
        next_date = next_date.replace(month=next_date.month + 1) if next_date.month < 12 else next_date.replace(year=next_date.year + 1, month=1)
    elif frequency == "yearly":
        next_date = next_date.replace(year=next_date.year + 1)
    
    await db.recurring_transactions.update_one(
        {"id": recurring_id},
        {"$set": {"next_due_date": next_date.isoformat()[:10]}}
    )
    
    return transaction_obj

# Alerts endpoint
@api_router.get("/alerts", response_model=List[Alert])
async def get_alerts(days_ahead: int = 15):
    today = datetime.now(timezone.utc).date()
    end_date = today + timedelta(days=days_ahead)
    
    # Get user settings for reminder days
    settings = await db.settings.find_one({"id": "user_settings"}, {"_id": 0})
    reminder_days = [10, 5, 3, 1]  # Default
    if settings and "reminders" in settings:
        reminder_days = settings["reminders"].get("days_before", [10, 5, 3, 1])
    
    alerts = []
    
    # Get unpaid transactions with upcoming dates
    transactions = await db.transactions.find({
        "is_paid": False,
        "date": {"$gte": today.isoformat(), "$lte": end_date.isoformat()}
    }, {"_id": 0}).to_list(100)
    
    for t in transactions:
        due_date = datetime.fromisoformat(t["date"]).date()
        days_until = (due_date - today).days
        alerts.append(Alert(
            id=f"t-{t['id']}",
            transaction_id=t["id"],
            description=t["description"],
            amount=t["amount"],
            type=t["type"],
            due_date=t["date"],
            days_until_due=days_until,
            is_recurring=False
        ))
    
    # Get recurring transactions with upcoming due dates
    recurring = await db.recurring_transactions.find({
        "is_active": True,
        "next_due_date": {"$gte": today.isoformat(), "$lte": end_date.isoformat()}
    }, {"_id": 0}).to_list(100)
    
    for r in recurring:
        due_date = datetime.fromisoformat(r["next_due_date"]).date()
        days_until = (due_date - today).days
        alerts.append(Alert(
            id=f"r-{r['id']}",
            transaction_id=r["id"],
            description=r["description"],
            amount=r["amount"],
            type=r["type"],
            due_date=r["next_due_date"],
            days_until_due=days_until,
            is_recurring=True
        ))
    
    # Sort by due date
    alerts.sort(key=lambda x: x.days_until_due)
    return alerts

# Dashboard stats endpoint
@api_router.get("/dashboard/stats")
async def get_dashboard_stats(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None
):
    # Default to current month
    if not start_date:
        today = datetime.now(timezone.utc)
        start_date = today.replace(day=1).strftime("%Y-%m-%d")
    if not end_date:
        today = datetime.now(timezone.utc)
        # Last day of current month
        if today.month == 12:
            end_date = today.replace(year=today.year + 1, month=1, day=1) - timedelta(days=1)
        else:
            end_date = today.replace(month=today.month + 1, day=1) - timedelta(days=1)
        end_date = end_date.strftime("%Y-%m-%d")
    
    # Get all transactions in date range
    transactions = await db.transactions.find({
        "date": {"$gte": start_date, "$lte": end_date}
    }, {"_id": 0}).to_list(1000)
    
    # Get all categories
    categories = await db.categories.find({}, {"_id": 0}).to_list(100)
    category_map = {c["id"]: c for c in categories}
    
    # Calculate totals
    total_income = sum(t["amount"] for t in transactions if t["type"] == "income")
    total_expenses = sum(t["amount"] for t in transactions if t["type"] == "expense")
    balance = total_income - total_expenses
    
    # Group by category
    income_by_category = {}
    expenses_by_category = {}
    
    for t in transactions:
        cat_id = t["category_id"]
        cat = category_map.get(cat_id, {"name": "Autre", "color": "#888888"})
        
        if t["type"] == "income":
            if cat_id not in income_by_category:
                income_by_category[cat_id] = {"name": cat["name"], "color": cat["color"], "amount": 0}
            income_by_category[cat_id]["amount"] += t["amount"]
        else:
            if cat_id not in expenses_by_category:
                expenses_by_category[cat_id] = {"name": cat["name"], "color": cat["color"], "amount": 0}
            expenses_by_category[cat_id]["amount"] += t["amount"]
    
    # Daily summary
    daily_data = {}
    for t in transactions:
        date = t["date"]
        if date not in daily_data:
            daily_data[date] = {"date": date, "income": 0, "expenses": 0}
        if t["type"] == "income":
            daily_data[date]["income"] += t["amount"]
        else:
            daily_data[date]["expenses"] += t["amount"]
    
    daily_summary = sorted(daily_data.values(), key=lambda x: x["date"])
    
    # Recent transactions (last 10)
    recent = sorted(transactions, key=lambda x: x["date"], reverse=True)[:10]
    for t in recent:
        cat = category_map.get(t["category_id"], {"name": "Autre", "color": "#888888"})
        t["category_name"] = cat["name"]
        t["category_color"] = cat["color"]
    
    return {
        "total_income": total_income,
        "total_expenses": total_expenses,
        "balance": balance,
        "income_by_category": list(income_by_category.values()),
        "expenses_by_category": list(expenses_by_category.values()),
        "recent_transactions": recent,
        "daily_summary": daily_summary
    }

# Report for custom date range - for PDF generation
@api_router.get("/report/custom")
async def get_custom_report(start_date: str, end_date: str):
    # Get all transactions in date range that are PAID
    paid_transactions = await db.transactions.find({
        "is_paid": True,
        "date": {"$gte": start_date, "$lte": end_date}
    }, {"_id": 0}).sort("date", 1).to_list(10000)
    
    # Get all categories
    categories = await db.categories.find({}, {"_id": 0}).to_list(100)
    category_map = {c["id"]: c for c in categories}
    
    # Group by date
    daily_data = {}
    total_income = 0
    total_expenses = 0
    
    for t in paid_transactions:
        date = t["date"]
        if date not in daily_data:
            daily_data[date] = {
                "date": date,
                "income": 0,
                "expenses": 0,
                "transactions": []
            }
        
        amount = t["amount"]
        cat = category_map.get(t["category_id"], {"name": "Autre", "color": "#888888"})
        
        if t["type"] == "income":
            daily_data[date]["income"] += amount
            total_income += amount
        else:
            daily_data[date]["expenses"] += amount
            total_expenses += amount
        
        daily_data[date]["transactions"].append({
            "id": t["id"],
            "description": t["description"],
            "amount": t["amount"],
            "type": t["type"],
            "category_name": cat["name"],
            "category_color": cat["color"]
        })
    
    # Get unpaid transactions in date range
    pending = await db.transactions.find({
        "is_paid": False,
        "date": {"$gte": start_date, "$lte": end_date}
    }, {"_id": 0}).to_list(1000)
    
    pending_income = sum(t["amount"] for t in pending if t["type"] == "income")
    pending_expenses = sum(t["amount"] for t in pending if t["type"] == "expense")
    
    # Sort daily data
    sorted_days = sorted(daily_data.values(), key=lambda x: x["date"])
    
    # All transactions for table
    all_transactions = []
    for day in sorted_days:
        for t in day["transactions"]:
            t["date"] = day["date"]
            all_transactions.append(t)
    
    return {
        "start_date": start_date,
        "end_date": end_date,
        "total_income": total_income,
        "total_expenses": total_expenses,
        "balance": total_income - total_expenses,
        "pending_income": pending_income,
        "pending_expenses": pending_expenses,
        "daily_summary": sorted_days,
        "transactions": all_transactions
    }

# Daily report endpoint - based on actually received/paid transactions
@api_router.get("/report/daily")
async def get_daily_report():
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    
    # Get ALL transactions up to today that are PAID
    all_paid = await db.transactions.find({
        "is_paid": True,
        "date": {"$lte": today}
    }, {"_id": 0}).sort("date", 1).to_list(10000)
    
    # Get all categories
    categories = await db.categories.find({}, {"_id": 0}).to_list(100)
    category_map = {c["id"]: c for c in categories}
    
    # Calculate cumulative balance day by day
    daily_balances = {}
    running_balance = 0
    
    for t in all_paid:
        date = t["date"]
        if date not in daily_balances:
            daily_balances[date] = {
                "date": date,
                "income": 0,
                "expenses": 0,
                "day_balance": 0,
                "cumulative_balance": 0,
                "transactions": []
            }
        
        amount = t["amount"]
        if t["type"] == "income":
            daily_balances[date]["income"] += amount
            running_balance += amount
        else:
            daily_balances[date]["expenses"] += amount
            running_balance -= amount
        
        daily_balances[date]["day_balance"] = daily_balances[date]["income"] - daily_balances[date]["expenses"]
        daily_balances[date]["cumulative_balance"] = running_balance
        
        # Add transaction details
        cat = category_map.get(t["category_id"], {"name": "Autre", "color": "#888888"})
        daily_balances[date]["transactions"].append({
            "id": t["id"],
            "description": t["description"],
            "amount": t["amount"],
            "type": t["type"],
            "category_name": cat["name"],
            "category_color": cat["color"]
        })
    
    # Get today's data
    today_data = daily_balances.get(today, {
        "date": today,
        "income": 0,
        "expenses": 0,
        "day_balance": 0,
        "cumulative_balance": running_balance,
        "transactions": []
    })
    
    # Get unpaid transactions (pending)
    pending = await db.transactions.find({
        "is_paid": False
    }, {"_id": 0}).to_list(1000)
    
    pending_income = sum(t["amount"] for t in pending if t["type"] == "income")
    pending_expenses = sum(t["amount"] for t in pending if t["type"] == "expense")
    
    # Last 30 days for chart
    sorted_days = sorted(daily_balances.values(), key=lambda x: x["date"])
    last_30_days = sorted_days[-30:] if len(sorted_days) > 30 else sorted_days
    
    # Total encaissé
    total_income_paid = sum(d["income"] for d in daily_balances.values())
    total_expenses_paid = sum(d["expenses"] for d in daily_balances.values())
    
    return {
        "today": today,
        "current_balance": running_balance,
        "today_income": today_data["income"],
        "today_expenses": today_data["expenses"],
        "today_transactions": today_data["transactions"],
        "total_income_paid": total_income_paid,
        "total_expenses_paid": total_expenses_paid,
        "pending_income": pending_income,
        "pending_expenses": pending_expenses,
        "daily_history": last_30_days
    }

# Seed default categories
@api_router.post("/seed-categories")
async def seed_default_categories():
    default_categories = [
        {"name": "Salaire", "type": "income", "color": "#2E5C44", "icon": "wallet"},
        {"name": "Freelance", "type": "income", "color": "#4A8C6F", "icon": "briefcase"},
        {"name": "Investissements", "type": "income", "color": "#6BAF92", "icon": "trending-up"},
        {"name": "Autres revenus", "type": "income", "color": "#D4A373", "icon": "plus-circle"},
        {"name": "Loyer / Hypothèque", "type": "expense", "color": "#BC4B51", "icon": "home"},
        {"name": "Hydro-Ottawa", "type": "expense", "color": "#D4774C", "icon": "zap"},
        {"name": "Épicerie", "type": "expense", "color": "#E09F3E", "icon": "shopping-cart"},
        {"name": "Transport / Essence", "type": "expense", "color": "#9B5DE5", "icon": "car"},
        {"name": "Santé / Pharmacie", "type": "expense", "color": "#F15BB5", "icon": "heart"},
        {"name": "Loisirs / Sorties", "type": "expense", "color": "#00BBF9", "icon": "music"},
        {"name": "Abonnements", "type": "expense", "color": "#00F5D4", "icon": "repeat"},
        {"name": "Internet / Téléphone", "type": "expense", "color": "#6366F1", "icon": "smartphone"},
        {"name": "Assurance", "type": "expense", "color": "#8B5CF6", "icon": "shield"},
        {"name": "Garderie / Éducation", "type": "expense", "color": "#EC4899", "icon": "book-open"},
        {"name": "Restaurants", "type": "expense", "color": "#F97316", "icon": "utensils"},
        {"name": "Vêtements", "type": "expense", "color": "#14B8A6", "icon": "shirt"},
        {"name": "OC Transpo", "type": "expense", "color": "#3B82F6", "icon": "bus"},
        {"name": "Chauffage / Gaz", "type": "expense", "color": "#EF4444", "icon": "flame"},
        {"name": "Impôts / Taxes", "type": "expense", "color": "#F59E0B", "icon": "file-text"},
        {"name": "Autres dépenses", "type": "expense", "color": "#686866", "icon": "more-horizontal"},
    ]
    
    created = []
    for cat_data in default_categories:
        existing = await db.categories.find_one({"name": cat_data["name"]}, {"_id": 0})
        if not existing:
            category_obj = Category(**cat_data)
            doc = category_obj.model_dump()
            await db.categories.insert_one(doc)
            created.append(cat_data["name"])
    
    return {"message": f"Catégories créées: {', '.join(created) if created else 'Toutes les catégories existent déjà'}"}

# ==================== ACCOUNTS ENDPOINTS (Banque, Crédit & Comptant) ====================

@api_router.post("/accounts", response_model=Account)
async def create_account(account: AccountCreate):
    account_data = account.model_dump()
    account_data["current_balance"] = account_data.get("initial_balance", 0)
    account_obj = Account(**account_data)
    doc = account_obj.model_dump()
    await db.accounts.insert_one(doc)
    return account_obj

@api_router.get("/accounts", response_model=List[Account])
async def get_accounts(account_type: Optional[AccountType] = None):
    query = {}
    if account_type:
        query["account_type"] = account_type
    accounts = await db.accounts.find(query, {"_id": 0}).to_list(100)
    return accounts

@api_router.get("/accounts/{account_id}", response_model=Account)
async def get_account(account_id: str):
    account = await db.accounts.find_one({"id": account_id}, {"_id": 0})
    if not account:
        raise HTTPException(status_code=404, detail="Compte non trouvé")
    return account

@api_router.put("/accounts/{account_id}", response_model=Account)
async def update_account(account_id: str, account: AccountCreate):
    existing = await db.accounts.find_one({"id": account_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Compte non trouvé")
    
    update_data = account.model_dump()
    await db.accounts.update_one({"id": account_id}, {"$set": update_data})
    updated = await db.accounts.find_one({"id": account_id}, {"_id": 0})
    return updated

@api_router.delete("/accounts/{account_id}")
async def delete_account(account_id: str):
    result = await db.accounts.delete_one({"id": account_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Compte non trouvé")
    return {"message": "Compte supprimé"}

@api_router.post("/seed-accounts")
async def seed_default_accounts():
    """Create default accounts if they don't exist (Comptant)"""
    default_accounts = [
        {"name": "Comptant", "account_type": "comptant", "account_number": None, "initial_balance": 0},
    ]
    
    created = []
    for acc_data in default_accounts:
        existing = await db.accounts.find_one({"name": acc_data["name"], "account_type": acc_data["account_type"]}, {"_id": 0})
        if not existing:
            account_obj = Account(**acc_data)
            doc = account_obj.model_dump()
            await db.accounts.insert_one(doc)
            created.append(acc_data["name"])
    
    return {"message": f"Comptes créés: {', '.join(created) if created else 'Le compte Comptant existe déjà'}"}

# ==================== TRANSFERS ENDPOINTS ====================

@api_router.post("/transfers")
async def create_transfer(transfer: TransferBase):
    """Create a transfer between two accounts"""
    # Validate accounts exist
    from_account = await db.accounts.find_one({"id": transfer.from_account_id}, {"_id": 0})
    to_account = await db.accounts.find_one({"id": transfer.to_account_id}, {"_id": 0})
    
    if not from_account:
        raise HTTPException(status_code=404, detail="Compte source non trouvé")
    if not to_account:
        raise HTTPException(status_code=404, detail="Compte destination non trouvé")
    if transfer.from_account_id == transfer.to_account_id:
        raise HTTPException(status_code=400, detail="Les comptes source et destination doivent être différents")
    if transfer.amount <= 0:
        raise HTTPException(status_code=400, detail="Le montant doit être positif")
    
    # Create transfer record
    transfer_obj = Transfer(**transfer.model_dump())
    doc = transfer_obj.model_dump()
    await db.transfers.insert_one(doc)
    
    return {
        "message": "Transfert effectué",
        "transfer": transfer_obj.model_dump(),
        "from_account": from_account["name"],
        "to_account": to_account["name"]
    }

@api_router.get("/transfers")
async def get_transfers():
    """Get all transfers"""
    transfers = await db.transfers.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return transfers

@api_router.delete("/transfers/{transfer_id}")
async def delete_transfer(transfer_id: str):
    """Delete a transfer"""
    result = await db.transfers.delete_one({"id": transfer_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Transfert non trouvé")
    return {"message": "Transfert supprimé"}

# ==================== DEBTS ENDPOINTS (Emprunts & Dettes) ====================

@api_router.post("/debts", response_model=Debt)
async def create_debt(debt: DebtCreate):
    debt_obj = Debt(**debt.model_dump())
    doc = debt_obj.model_dump()
    await db.debts.insert_one(doc)
    return debt_obj

@api_router.get("/debts", response_model=List[Debt])
async def get_debts(debt_type: Optional[DebtType] = None, is_settled: Optional[bool] = None):
    query = {}
    if debt_type:
        query["debt_type"] = debt_type
    if is_settled is not None:
        query["is_settled"] = is_settled
    debts = await db.debts.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return debts

@api_router.get("/debts/{debt_id}", response_model=Debt)
async def get_debt(debt_id: str):
    debt = await db.debts.find_one({"id": debt_id}, {"_id": 0})
    if not debt:
        raise HTTPException(status_code=404, detail="Emprunt/dette non trouvé")
    return debt

@api_router.put("/debts/{debt_id}", response_model=Debt)
async def update_debt(debt_id: str, debt: DebtCreate):
    existing = await db.debts.find_one({"id": debt_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Emprunt/dette non trouvé")
    
    update_data = debt.model_dump()
    await db.debts.update_one({"id": debt_id}, {"$set": update_data})
    updated = await db.debts.find_one({"id": debt_id}, {"_id": 0})
    return updated

@api_router.delete("/debts/{debt_id}")
async def delete_debt(debt_id: str):
    # Delete associated repayments too
    await db.repayments.delete_many({"debt_id": debt_id})
    result = await db.debts.delete_one({"id": debt_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Emprunt/dette non trouvé")
    return {"message": "Emprunt/dette supprimé"}

# ==================== REPAYMENTS ENDPOINTS ====================

@api_router.post("/debts/{debt_id}/repayments")
async def create_repayment(debt_id: str, repayment: RepaymentBase):
    # Get debt
    debt = await db.debts.find_one({"id": debt_id}, {"_id": 0})
    if not debt:
        raise HTTPException(status_code=404, detail="Emprunt/dette non trouvé")
    
    # Create repayment
    repayment_data = repayment.model_dump()
    repayment_data["debt_id"] = debt_id
    repayment_obj = Repayment(**repayment_data)
    doc = repayment_obj.model_dump()
    await db.repayments.insert_one(doc)
    
    # Update debt amount_paid
    new_amount_paid = (debt.get("amount_paid", 0) or 0) + repayment.amount
    is_settled = new_amount_paid >= debt["amount"]
    await db.debts.update_one(
        {"id": debt_id},
        {"$set": {"amount_paid": new_amount_paid, "is_settled": is_settled}}
    )
    
    return {"message": "Remboursement enregistré", "repayment": repayment_obj.model_dump()}

@api_router.get("/debts/{debt_id}/repayments")
async def get_repayments(debt_id: str):
    repayments = await db.repayments.find({"debt_id": debt_id}, {"_id": 0}).sort("date", -1).to_list(1000)
    return repayments

@api_router.delete("/repayments/{repayment_id}")
async def delete_repayment(repayment_id: str):
    # Get repayment first
    repayment = await db.repayments.find_one({"id": repayment_id}, {"_id": 0})
    if not repayment:
        raise HTTPException(status_code=404, detail="Remboursement non trouvé")
    
    # Update debt amount_paid
    debt = await db.debts.find_one({"id": repayment["debt_id"]}, {"_id": 0})
    if debt:
        new_amount_paid = max(0, (debt.get("amount_paid", 0) or 0) - repayment["amount"])
        is_settled = new_amount_paid >= debt["amount"]
        await db.debts.update_one(
            {"id": debt["id"]},
            {"$set": {"amount_paid": new_amount_paid, "is_settled": is_settled}}
        )
    
    # Delete repayment
    await db.repayments.delete_one({"id": repayment_id})
    return {"message": "Remboursement supprimé"}

# ==================== PROJECTS ENDPOINTS ====================

@api_router.post("/projects", response_model=Project)
async def create_project(project: ProjectCreate):
    project_obj = Project(**project.model_dump())
    doc = project_obj.model_dump()
    await db.projects.insert_one(doc)
    return project_obj

@api_router.get("/projects", response_model=List[Project])
async def get_projects(status: Optional[ProjectStatus] = None, category: Optional[ProjectCategory] = None):
    query = {}
    if status:
        query["status"] = status
    if category:
        query["category"] = category
    projects = await db.projects.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
    
    # Calculate total_spent for each project
    for project in projects:
        expenses = await db.project_expenses.find({"project_id": project["id"], "is_paid": True}, {"_id": 0}).to_list(1000)
        project["total_spent"] = sum(e["amount"] for e in expenses)
    
    return projects

@api_router.get("/projects/{project_id}", response_model=Project)
async def get_project(project_id: str):
    project = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Projet non trouvé")
    
    # Calculate total_spent
    expenses = await db.project_expenses.find({"project_id": project_id, "is_paid": True}, {"_id": 0}).to_list(1000)
    project["total_spent"] = sum(e["amount"] for e in expenses)
    
    return project

@api_router.put("/projects/{project_id}", response_model=Project)
async def update_project(project_id: str, project: ProjectCreate):
    existing = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Projet non trouvé")
    
    update_data = project.model_dump()
    await db.projects.update_one({"id": project_id}, {"$set": update_data})
    updated = await db.projects.find_one({"id": project_id}, {"_id": 0})
    
    # Calculate total_spent
    expenses = await db.project_expenses.find({"project_id": project_id, "is_paid": True}, {"_id": 0}).to_list(1000)
    updated["total_spent"] = sum(e["amount"] for e in expenses)
    
    return updated

@api_router.delete("/projects/{project_id}")
async def delete_project(project_id: str):
    # Delete associated expenses too
    await db.project_expenses.delete_many({"project_id": project_id})
    result = await db.projects.delete_one({"id": project_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Projet non trouvé")
    return {"message": "Projet supprimé"}

# ==================== PROJECT EXPENSES ENDPOINTS ====================

@api_router.post("/projects/{project_id}/expenses")
async def create_project_expense(project_id: str, expense: ProjectExpenseBase):
    # Check project exists
    project = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Projet non trouvé")
    
    expense_data = expense.model_dump()
    expense_data["project_id"] = project_id
    expense_obj = ProjectExpense(**expense_data)
    doc = expense_obj.model_dump()
    await db.project_expenses.insert_one(doc)
    
    return {"message": "Dépense ajoutée", "expense": expense_obj.model_dump()}

@api_router.get("/projects/{project_id}/expenses")
async def get_project_expenses(project_id: str):
    expenses = await db.project_expenses.find({"project_id": project_id}, {"_id": 0}).sort("date", -1).to_list(1000)
    return expenses

@api_router.put("/projects/{project_id}/expenses/{expense_id}")
async def update_project_expense(project_id: str, expense_id: str, expense: ProjectExpenseBase):
    existing = await db.project_expenses.find_one({"id": expense_id, "project_id": project_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Dépense non trouvée")
    
    update_data = expense.model_dump()
    await db.project_expenses.update_one({"id": expense_id}, {"$set": update_data})
    updated = await db.project_expenses.find_one({"id": expense_id}, {"_id": 0})
    return updated

@api_router.delete("/projects/{project_id}/expenses/{expense_id}")
async def delete_project_expense(project_id: str, expense_id: str):
    result = await db.project_expenses.delete_one({"id": expense_id, "project_id": project_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Dépense non trouvée")
    return {"message": "Dépense supprimée"}

@api_router.patch("/projects/{project_id}/expenses/{expense_id}/toggle-paid")
async def toggle_expense_paid(project_id: str, expense_id: str):
    expense = await db.project_expenses.find_one({"id": expense_id, "project_id": project_id}, {"_id": 0})
    if not expense:
        raise HTTPException(status_code=404, detail="Dépense non trouvée")
    
    new_status = not expense.get("is_paid", False)
    await db.project_expenses.update_one({"id": expense_id}, {"$set": {"is_paid": new_status}})
    
    return {"message": "Statut mis à jour", "is_paid": new_status}

# ============ USER SETTINGS ENDPOINTS ============

@api_router.get("/settings")
async def get_settings():
    """Get user settings or return defaults"""
    settings = await db.settings.find_one({"id": "user_settings"}, {"_id": 0})
    if not settings:
        # Return default settings
        default_settings = AppSettings()
        return default_settings.model_dump()
    return settings

@api_router.put("/settings")
async def update_settings(settings_update: AppSettingsUpdate):
    """Update user settings"""
    existing = await db.settings.find_one({"id": "user_settings"}, {"_id": 0})
    
    if not existing:
        # Create new settings
        new_settings = AppSettings()
        settings_dict = new_settings.model_dump()
    else:
        settings_dict = dict(existing)
        # Remove _id if present
        if "_id" in settings_dict:
            del settings_dict["_id"]
    
    # Update only provided fields
    update_data = settings_update.model_dump(exclude_none=True)
    
    if "profile" in update_data:
        settings_dict["profile"] = {**settings_dict.get("profile", {}), **update_data["profile"]}
    if "reminders" in update_data:
        settings_dict["reminders"] = {**settings_dict.get("reminders", {}), **update_data["reminders"]}
    if "currency" in update_data:
        settings_dict["currency"] = update_data["currency"]
    if "language" in update_data:
        settings_dict["language"] = update_data["language"]
    if "theme" in update_data:
        settings_dict["theme"] = update_data["theme"]
    
    settings_dict["updated_at"] = datetime.now(timezone.utc).isoformat()
    settings_dict["id"] = "user_settings"
    
    await db.settings.update_one(
        {"id": "user_settings"}, 
        {"$set": settings_dict}, 
        upsert=True
    )
    
    return settings_dict

@api_router.post("/settings/seed")
async def seed_settings():
    """Create default settings if not exist"""
    existing = await db.settings.find_one({"id": "user_settings"}, {"_id": 0})
    if existing:
        # Remove _id if present in response
        if "_id" in existing:
            del existing["_id"]
        return {"message": "Settings already exist", "settings": existing}
    
    default_settings = AppSettings(
        profile=UserProfile(
            name="Utilisateur",
            photo_url=""
        )
    )
    doc = default_settings.model_dump()
    await db.settings.insert_one(doc)
    # Return without _id
    doc_response = {k: v for k, v in doc.items() if k != "_id"}
    return {"message": "Settings created", "settings": doc_response}

# ============ TODOS / À FAIRE ENDPOINTS ============

@api_router.get("/todos", response_model=List[Todo])
async def get_todos(completed: Optional[bool] = None, todo_type: Optional[str] = None):
    """Get all todos with optional filters"""
    query = {}
    if completed is not None:
        query["is_completed"] = completed
    if todo_type:
        query["todo_type"] = todo_type
    
    todos = await db.todos.find(query, {"_id": 0}).sort("created_at", -1).to_list(100)
    return todos

@api_router.post("/todos", response_model=Todo)
async def create_todo(todo: TodoCreate):
    """Create a new todo/note/memo"""
    new_todo = Todo(**todo.model_dump())
    doc = new_todo.model_dump()
    await db.todos.insert_one(doc)
    return new_todo

@api_router.get("/todos/{todo_id}", response_model=Todo)
async def get_todo(todo_id: str):
    """Get a single todo"""
    todo = await db.todos.find_one({"id": todo_id}, {"_id": 0})
    if not todo:
        raise HTTPException(status_code=404, detail="Élément non trouvé")
    return todo

@api_router.put("/todos/{todo_id}", response_model=Todo)
async def update_todo(todo_id: str, todo_update: TodoUpdate):
    """Update a todo"""
    existing = await db.todos.find_one({"id": todo_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Élément non trouvé")
    
    update_data = todo_update.model_dump(exclude_none=True)
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    await db.todos.update_one({"id": todo_id}, {"$set": update_data})
    
    updated = await db.todos.find_one({"id": todo_id}, {"_id": 0})
    return updated

@api_router.patch("/todos/{todo_id}/toggle")
async def toggle_todo(todo_id: str):
    """Toggle todo completion status"""
    todo = await db.todos.find_one({"id": todo_id}, {"_id": 0})
    if not todo:
        raise HTTPException(status_code=404, detail="Élément non trouvé")
    
    new_status = not todo.get("is_completed", False)
    await db.todos.update_one(
        {"id": todo_id}, 
        {"$set": {"is_completed": new_status, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    
    return {"message": "Statut mis à jour", "is_completed": new_status}

@api_router.delete("/todos/{todo_id}")
async def delete_todo(todo_id: str):
    """Delete a todo"""
    result = await db.todos.delete_one({"id": todo_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Élément non trouvé")
    return {"message": "Élément supprimé"}

# ============ MES COURSES (SHOPPING) ENDPOINTS ============

@api_router.get("/shopping/folders")
async def get_shopping_folders():
    """Get all shopping folders with stats"""
    folders = await db.shopping_folders.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    
    # Add stats for each folder
    for folder in folders:
        receipts = await db.shopping_receipts.find({"folder_id": folder["id"]}, {"_id": 0}).to_list(1000)
        folder["total_receipts"] = len(receipts)
        folder["total_amount"] = sum(r.get("total", 0) for r in receipts)
        
        # Get category breakdown
        categories = {}
        for receipt in receipts:
            for item in receipt.get("items", []):
                cat = item.get("category", "Autre")
                if cat not in categories:
                    categories[cat] = 0
                categories[cat] += item.get("total_price", 0)
        folder["categories"] = categories
    
    return folders

@api_router.post("/shopping/folders")
async def create_shopping_folder(folder: ShoppingFolderCreate):
    """Create a new shopping folder"""
    new_folder = ShoppingFolder(**folder.model_dump())
    doc = new_folder.model_dump()
    await db.shopping_folders.insert_one(doc)
    doc.pop("_id", None)
    return doc

@api_router.get("/shopping/folders/{folder_id}")
async def get_shopping_folder(folder_id: str):
    """Get a single folder with its receipts"""
    folder = await db.shopping_folders.find_one({"id": folder_id}, {"_id": 0})
    if not folder:
        raise HTTPException(status_code=404, detail="Dossier non trouvé")
    
    receipts = await db.shopping_receipts.find({"folder_id": folder_id}, {"_id": 0}).sort("date", -1).to_list(100)
    folder["receipts"] = receipts
    folder["total_amount"] = sum(r.get("total", 0) for r in receipts)
    
    # Category breakdown
    categories = {}
    for receipt in receipts:
        for item in receipt.get("items", []):
            cat = item.get("category", "Autre")
            if cat not in categories:
                categories[cat] = 0
            categories[cat] += item.get("total_price", 0)
    folder["categories"] = categories
    
    return folder

@api_router.put("/shopping/folders/{folder_id}")
async def update_shopping_folder(folder_id: str, folder_update: ShoppingFolderUpdate):
    """Update a shopping folder"""
    existing = await db.shopping_folders.find_one({"id": folder_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Dossier non trouvé")
    
    update_data = folder_update.model_dump(exclude_none=True)
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    await db.shopping_folders.update_one({"id": folder_id}, {"$set": update_data})
    return {"message": "Dossier mis à jour"}

@api_router.delete("/shopping/folders/{folder_id}")
async def delete_shopping_folder(folder_id: str):
    """Delete a folder and all its receipts"""
    result = await db.shopping_folders.delete_one({"id": folder_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Dossier non trouvé")
    
    # Delete all receipts in the folder
    await db.shopping_receipts.delete_many({"folder_id": folder_id})
    return {"message": "Dossier et reçus supprimés"}

@api_router.post("/shopping/folders/{folder_id}/receipts")
async def upload_receipt(folder_id: str, file: UploadFile = File(...), background_tasks: BackgroundTasks = None):
    """Upload and analyze a receipt image"""
    import base64
    
    # Verify folder exists
    folder = await db.shopping_folders.find_one({"id": folder_id}, {"_id": 0})
    if not folder:
        raise HTTPException(status_code=404, detail="Dossier non trouvé")
    
    # Validate file type
    allowed_types = ["image/jpeg", "image/png", "image/webp"]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Utilisez JPG, PNG ou WebP")
    
    # Read and validate size
    contents = await file.read()
    if len(contents) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image trop volumineuse (max 10MB)")
    
    # Upload to storage
    ext = file.filename.split(".")[-1] if "." in file.filename else "jpg"
    file_path = f"{APP_NAME}/receipts/{folder_id}/{uuid.uuid4()}.{ext}"
    try:
        result = put_object(file_path, contents, file.content_type)
        image_url = f"/api/files/{result['path']}"
    except Exception as e:
        logging.error(f"Storage upload failed: {e}")
        raise HTTPException(status_code=500, detail="Erreur lors de l'upload du fichier")
    
    # Create receipt record (not yet processed)
    receipt = ShoppingReceipt(
        folder_id=folder_id,
        image_url=image_url,
        is_processed=False
    )
    receipt_doc = receipt.model_dump()
    await db.shopping_receipts.insert_one(receipt_doc)
    receipt_doc.pop("_id", None)
    
    # Analyze with AI in background
    background_tasks.add_task(analyze_receipt_background, receipt.id, contents)
    
    return receipt_doc


async def analyze_receipt_background(receipt_id: str, image_bytes: bytes):
    """Background task to analyze receipt with AI"""
    import base64
    import json
    import asyncio
    from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
    
    try:
        image_base64 = base64.b64encode(image_bytes).decode('utf-8')
        
        chat = LlmChat(
            api_key=EMERGENT_KEY,
            session_id=f"receipt-{receipt_id}",
            system_message="""Tu es un assistant qui analyse les tickets de caisse/reçus.
Extrais les informations suivantes au format JSON:
{
  "store_name": "Nom du magasin",
  "date": "YYYY-MM-DD",
  "items": [
    {"name": "Nom produit", "quantity": 1, "unit_price": 100, "total_price": 100, "category": "Alimentation"}
  ],
  "total": 1000
}
Les catégories possibles sont: Alimentation, Boissons, Hygiène, Ménage, Vêtements, Électronique, Santé, Transport, Autre.
Si tu ne peux pas lire certaines informations, mets null.
Réponds UNIQUEMENT avec le JSON, sans texte autour."""
        ).with_model("gemini", "gemini-2.0-flash")
        
        image_content = ImageContent(image_base64=image_base64)
        user_message = UserMessage(
            text="Analyse ce ticket de caisse et extrais les informations.",
            file_contents=[image_content]
        )
        
        # Add timeout of 90 seconds
        response = await asyncio.wait_for(chat.send_message(user_message), timeout=90)
        
        # Parse the response
        response_text = response.strip()
        if response_text.startswith("```json"):
            response_text = response_text[7:]
        if response_text.startswith("```"):
            response_text = response_text[3:]
        if response_text.endswith("```"):
            response_text = response_text[:-3]
        
        data = json.loads(response_text.strip())
        
        # Update receipt with extracted data
        update_data = {
            "store_name": data.get("store_name"),
            "date": data.get("date", datetime.now(timezone.utc).date().isoformat()),
            "items": data.get("items", []),
            "total": data.get("total", 0),
            "is_processed": True,
            "raw_text": response
        }
        
        await db.shopping_receipts.update_one(
            {"id": receipt_id},
            {"$set": update_data}
        )
        logging.info(f"Receipt {receipt_id} analyzed successfully")
        
    except asyncio.TimeoutError:
        logging.error(f"AI analysis timed out for receipt {receipt_id}")
        await db.shopping_receipts.update_one(
            {"id": receipt_id},
            {"$set": {"is_processed": True, "raw_text": "Erreur: Délai d'analyse dépassé. Veuillez réessayer."}}
        )
    except json.JSONDecodeError as e:
        logging.error(f"Failed to parse AI response for receipt {receipt_id}: {e}")
        await db.shopping_receipts.update_one(
            {"id": receipt_id},
            {"$set": {"is_processed": True, "raw_text": f"Erreur de parsing: {str(e)}"}}
        )
    except Exception as e:
        logging.error(f"AI analysis failed for receipt {receipt_id}: {e}")
        await db.shopping_receipts.update_one(
            {"id": receipt_id},
            {"$set": {"is_processed": True, "raw_text": f"Erreur d'analyse: {str(e)}"}}
        )

@api_router.get("/shopping/receipts/{receipt_id}")
async def get_receipt(receipt_id: str):
    """Get a single receipt"""
    receipt = await db.shopping_receipts.find_one({"id": receipt_id}, {"_id": 0})
    if not receipt:
        raise HTTPException(status_code=404, detail="Reçu non trouvé")
    return receipt

@api_router.put("/shopping/receipts/{receipt_id}")
async def update_receipt(receipt_id: str, items: List[ShoppingItem], total: float):
    """Manually update receipt items"""
    existing = await db.shopping_receipts.find_one({"id": receipt_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Reçu non trouvé")
    
    await db.shopping_receipts.update_one(
        {"id": receipt_id},
        {"$set": {"items": [item.model_dump() for item in items], "total": total, "is_processed": True}}
    )
    return {"message": "Reçu mis à jour"}

@api_router.delete("/shopping/receipts/{receipt_id}")
async def delete_receipt(receipt_id: str):
    """Delete a receipt"""
    result = await db.shopping_receipts.delete_one({"id": receipt_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Reçu non trouvé")
    return {"message": "Reçu supprimé"}

# ============ FILE UPLOAD ENDPOINTS ============

@api_router.post("/upload/profile-photo")
async def upload_profile_photo(file: UploadFile = File(...)):
    """Upload profile photo and update user settings"""
    try:
        # Validate file type
        allowed_types = ["image/jpeg", "image/png", "image/webp", "image/gif"]
        if file.content_type not in allowed_types:
            raise HTTPException(status_code=400, detail="Type de fichier non autorisé. Utilisez JPG, PNG, WebP ou GIF.")
        
        # Validate file size (max 5MB)
        contents = await file.read()
        if len(contents) > 5 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Fichier trop volumineux. Maximum 5MB.")
        
        # Generate unique filename
        ext = file.filename.split(".")[-1] if "." in file.filename else "jpg"
        file_path = f"{APP_NAME}/profile/{uuid.uuid4()}.{ext}"
        
        # Upload to storage
        result = put_object(file_path, contents, file.content_type)
        
        # Store file reference in DB
        file_record = {
            "id": str(uuid.uuid4()),
            "storage_path": result["path"],
            "original_filename": file.filename,
            "content_type": file.content_type,
            "size": result.get("size", len(contents)),
            "type": "profile_photo",
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await db.files.insert_one(file_record)
        
        # Update user settings with new photo
        photo_url = f"/api/files/{result['path']}"
        await db.settings.update_one(
            {"id": "user_settings"},
            {"$set": {"profile.photo_url": photo_url, "updated_at": datetime.now(timezone.utc).isoformat()}},
            upsert=True
        )
        
        return {
            "message": "Photo uploadée avec succès",
            "photo_url": photo_url,
            "file_id": file_record["id"]
        }
    except HTTPException:
        raise
    except Exception as e:
        logging.error(f"Upload error: {e}")
        raise HTTPException(status_code=500, detail=f"Erreur lors de l'upload: {str(e)}")

@api_router.get("/files/{path:path}")
async def get_file(path: str):
    """Serve uploaded files"""
    try:
        # Get file from storage
        data, content_type = get_object(path)
        return Response(content=data, media_type=content_type)
    except Exception as e:
        logging.error(f"File download error: {e}")
        raise HTTPException(status_code=404, detail="Fichier non trouvé")

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
