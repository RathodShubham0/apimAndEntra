from models.user import User

users_db = []
current_id = 1

def create_user(name: str, email: str, role: str, product_group: str):
    global current_id
    user = User(id=current_id, name=name, email=email, role=role, product_group=product_group)
    users_db.append(user)
    current_id += 1
    return user

def get_users():
    return users_db

def get_user(user_id: int):
    for user in users_db:
        if user.id == user_id:
            return user
    return None

def update_user(user_id: int, name: str = None, email: str = None, role: str = None, product_group: str = None):
    user = get_user(user_id)
    if user:
        if name is not None:
            user.name = name
        if email is not None:
            user.email = email
        if role is not None:
            user.role = role
        if product_group is not None:
            user.product_group = product_group
    return user

def delete_user(user_id: int):
    user = get_user(user_id)
    if user:
        users_db.remove(user)
        return True
    return False