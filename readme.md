run pyproject 
Step 1: Create Virtual Environment
    python -m venv venv

Step 2: Activate Virtual Environment
On Windows (PowerShell):
    venv\Scripts\Activate

Step 3: Install Dependencies
If you have requirements.txt:
    pip install -r requirements.txt

Step 4: Run Backend Server
    uvicorn main:app --reload



list fields - 1. RBAC Setup (Product Group-wise)
we need to set up RBAC (PG wise) by defining Super Admin, Admin, and User roles The Super Admin should have both Admin and User access and be able to create Admins as well as Users The Admin should be able to create Users and also have an Approver role


user
super admin - acces of both  
admin
