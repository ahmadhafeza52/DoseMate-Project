
from dataclasses import dataclass


@dataclass
class User:
    user_id: str
    first_name: str
    last_name: str
    email: str
    role: str = "User"
    account_status: str = "ACTIVE"

    def to_dictionary(self) -> dict:
        user_data = {
            "userId": self.user_id,
            "firstName": self.first_name,
            "lastName": self.last_name,
            "email": self.email,
            "role": self.role,
            "accountStatus": self.account_status
        }

        return user_data
