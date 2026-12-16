PayAssured – Full Stack Internship Assignment
Submission Deadline: 05:00 PM on 16th DEC 2026 (IST)

Context
Modern organizations rely on various technology resources, including laptops, software subscriptions, cloud services, third-party APIs, domains and other digital infrastructure.

As an organization grows, managing these resources through spreadsheets and manual processes becomes increasingly difficult.

Common challenges include:

Tracking company-owned IT assets
Monitoring software subscriptions
Managing recurring technology expenses
Identifying upcoming subscription renewals
Tracking assets assigned to employees
Identifying unused resources and unnecessary expenses
This assignment simulates a real internal technology management application that could be used by PayAssured.

The purpose of this assignment is to evaluate your ability to:

Understand and translate business requirements
Build a full-stack solution from scratch
Design clean REST APIs and relational databases
Develop a Node.js-based frontend
Build and document a Python backend
Implement financial calculations and business logic
Develop interactive dashboards
Write clean and maintainable code
Make the project easy for another developer to set up and run
Assignment: Smart IT Asset & Subscription Management System
The objective is to build an internal technology management platform that allows an organization to:

Manage employees
Track company-owned IT assets
Assign assets to employees
Manage software and cloud subscriptions
Monitor recurring technology expenses
Identify upcoming subscription renewals
View consolidated information through a dashboard
1. Employee Management
Create a module to add and manage employees.

Required Fields
Employee Name
Employee ID
Email Address
Department
Employment Status (Active, Inactive)
Functional Requirements
A form to create an employee
A page to list employees
Employee ID and email must be unique
Ability to filter employees by department
Ability to update employee details
Only active employees can receive new IT asset assignments
2. IT Asset Management
Create a module to maintain a centralized inventory of company-owned IT assets.

Required Fields
Asset Name
Asset ID
Asset Category
Brand
Model
Serial Number
Purchase Date
Purchase Price
Warranty Expiry Date
Asset Status
Assigned Employee (Optional)
Additional Notes
Asset Categories
Laptop
Desktop
Mobile Phone
Monitor
Networking Equipment
Accessories
Other
Asset Status Options
Available
Assigned
Under Maintenance
Retired
Functional Requirements
Asset Creation
A form to register a new IT asset
Asset ID must be unique
Purchase price must be greater than zero
Warranty expiry date cannot be earlier than the purchase date
Newly created assets should have an Available status by default
Asset List Page
Display the following information:

Asset ID
Asset Name
Category
Brand
Purchase Price
Assigned Employee
Warranty Expiry Date
Status
Asset Assignment
Allow users to:

Assign an available asset to an active employee
Unassign an asset from an employee
View assets currently assigned to an employee
When an asset is assigned, its status should automatically change to Assigned.

When an asset is unassigned, its status should automatically change to Available.

Assets under maintenance or retired cannot be assigned.

An asset cannot be assigned to multiple employees simultaneously.

Asset Detail Page
Display all asset information and allow users to:

Update asset details
Assign or unassign an employee
Change asset status
Update additional notes
Filters and Sorting
Filter by asset category
Filter by asset status
Filter by assigned employee
Sort by purchase price
Sort by purchase date
Search by asset name, asset ID or serial number
3. Software Subscription Management
Create a module to manage recurring software and technology subscriptions used by the organization.

Examples include:

Google Workspace
GitHub
Cloud hosting services
CRM platforms
AI API services
Domain registrations
Email services
Project management tools
Required Fields
Subscription Name
Service Provider
Subscription Category
Subscription Cost
Billing Cycle
Subscription Start Date
Next Renewal Date
Number of Licenses
Used Licenses
Subscription Status
Auto-Renewal Enabled (Yes, No)
Additional Notes
Subscription Categories
Productivity Software
Cloud Infrastructure
Artificial Intelligence
Developer Tools
Security
Domain and Hosting
Communication
Other
Billing Cycle Options
Monthly
Quarterly
Half-Yearly
Yearly
Subscription Status Options
Active
Expired
Cancelled
Functional Requirements
Subscription Creation
A form to register a new subscription
Subscription cost must be greater than zero
Number of licenses must be greater than zero
Used licenses cannot exceed purchased licenses
Next renewal date cannot be earlier than the subscription start date
Subscription List Page
Display:

Subscription Name
Service Provider
Category
Subscription Cost
Billing Cycle
Next Renewal Date
License Utilization
Subscription Status
Subscription Detail Page
Allow users to:

Update subscription details
Change subscription status
Update subscription cost
Update license usage
Modify renewal date
Enable or disable auto-renewal
Subscription Renewal
Provide a renewal action for active subscriptions.

When a subscription is renewed, calculate the next renewal date according to its billing cycle.

Example:

Current Renewal Date	Billing Cycle	Next Renewal Date
15 January 2027	Monthly	15 February 2027
15 January 2027	Quarterly	15 April 2027
15 January 2027	Half-Yearly	15 July 2027
15 January 2027	Yearly	15 January 2028
Use calendar-based date calculations rather than fixed numbers of days.

Auto-renewal is an informational setting. No actual payment integration is required.

4. Expense Calculation & Business Logic
The application must calculate the monthly and annual equivalent cost of active subscriptions.

Monthly Equivalent Cost
Monthly subscription: Subscription Cost
Quarterly subscription: Subscription Cost / 3
Half-Yearly subscription: Subscription Cost / 6
Yearly subscription: Subscription Cost / 12
Annual Equivalent Cost
Monthly subscription: Subscription Cost × 12
Quarterly subscription: Subscription Cost × 4
Half-Yearly subscription: Subscription Cost × 2
Yearly subscription: Subscription Cost
Example
Subscription	Billing Cycle	Cost	Monthly Equivalent	Annual Equivalent
Google Workspace	Monthly	₹10,000	₹10,000	₹1,20,000
GitHub	Yearly	₹24,000	₹2,000	₹24,000
Cloud Hosting	Quarterly	₹30,000	₹10,000	₹1,20,000
Total	-	-	₹22,000	₹2,64,000
All monetary values should be handled in Indian Rupees (INR).

Cancelled and expired subscriptions must be excluded from recurring expense calculations.

License Utilization
Calculate subscription license utilization using:

License Utilization (%) = (Used Licenses / Purchased Licenses) × 100
Example:

Purchased Licenses: 20
Used Licenses: 12
Unused Licenses: 8
License Utilization: 60%
Highlight subscriptions with license utilization below 50%.

Estimated Unused License Cost
Calculate the estimated monthly cost of unused licenses using:

Monthly Equivalent Cost × (Unused Licenses / Purchased Licenses)
This is an estimated allocation of subscription costs and does not necessarily represent actual savings.

5. Technology Management Dashboard
Create a dashboard that provides a consolidated overview of the organization's technology resources and expenses.

Dashboard Metrics
Display the following summary cards:

Total IT Assets
Assigned Assets
Available Assets
Assets Under Maintenance
Total IT Asset Purchase Value
Active Software Subscriptions
Estimated Monthly Subscription Expenses
Estimated Annual Subscription Expenses
Subscriptions Renewing Within 30 Days
Assets with Warranty Expiring Within 30 Days
Total Unused Software Licenses
Estimated Monthly Unused License Cost
Dashboard Visualizations
Include at least two of the following:

Subscription expenses by category
IT asset distribution by category
IT asset distribution by status
Monthly equivalent expenses by service provider
Software license utilization
Upcoming Renewals
Display active subscriptions whose renewal dates fall within the next 30 days.

Warranty Expiry
Display non-retired assets whose warranty expires within the next 30 days.

Dashboard Requirements
Dashboard data must be dynamically fetched from the backend
All calculations must be based on database records
Hardcoded dashboard values are not permitted
Date-based calculations must use Indian Standard Time (IST)
Technical Requirements
6. Frontend (Node.js)
You may use any Node.js-based frontend framework, including:

React
Next.js
Express with templates
Mandatory Pages
Dashboard
Employee Management Page
IT Asset List Page
IT Asset Creation Page
IT Asset Detail Page
Subscription List Page
Subscription Creation Page
Subscription Detail Page
Minimum UI Requirements
Clean and functional user interface
Responsive layout
Navigation between modules
Form validation
Loading states
Meaningful error messages
Search and filtering
Confirmation messages after successful operations
Empty-state handling
You may use any suitable CSS framework, component library or charting library.

7. Backend (Python – Flask or FastAPI)
The backend must be developed using Flask or FastAPI.

Expose the following REST API endpoints.

Employee APIs
POST /employees
GET /employees
GET /employees/{id}
PATCH /employees/{id}
IT Asset APIs
POST /assets
GET /assets
GET /assets/{id}
PATCH /assets/{id}
POST /assets/{id}/assign
POST /assets/{id}/unassign
Subscription APIs
POST /subscriptions
GET /subscriptions
GET /subscriptions/{id}
PATCH /subscriptions/{id}
POST /subscriptions/{id}/renew
Dashboard APIs
GET /dashboard/summary
GET /dashboard/expenses
GET /dashboard/upcoming-renewals
API Requirements
Proper HTTP status codes
Input validation
Meaningful error responses
Consistent JSON response formats
Filtering and sorting through query parameters
Proper handling of invalid resource IDs
Environment-based database configuration
CORS configuration wherever required
Example:

GET /assets?status=Available&category=Laptop

GET /subscriptions?status=Active&billing_cycle=Monthly
8. Database (MySQL or PostgreSQL)
Use either MySQL or PostgreSQL as the relational database.

Create the following relational tables.

Table: employees
id (Primary Key)
employee_id (Unique)
employee_name
email (Unique)
department
employment_status
created_at
updated_at
Table: assets
id (Primary Key)
asset_code (Unique)
asset_name
asset_category
brand
model
serial_number
purchase_date
purchase_price
warranty_expiry_date
asset_status
assigned_employee_id (Foreign Key → employees.id, Nullable)
notes
created_at
updated_at
Table: subscriptions
id (Primary Key)
subscription_name
service_provider
subscription_category
subscription_cost
billing_cycle
subscription_start_date
next_renewal_date
total_licenses
used_licenses
subscription_status
auto_renewal
notes
created_at
updated_at
Database Requirements
Proper primary and foreign key constraints
Appropriate data types
Unique constraints wherever required
Decimal data types for monetary values
Appropriate indexes for frequently filtered columns
Proper handling of nullable fields
Maintain referential integrity
Provide a schema.sql file or database migration files
Candidates may introduce additional tables if required and explain their design decisions in the README.

9. Sample Data
Provide a database seed file or script containing at least:

5 employees
10 IT assets
8 software subscriptions
Different asset categories
Different asset statuses
Different subscription billing cycles
Subscriptions with upcoming renewal dates
Assets with upcoming warranty expiry dates
Subscriptions with unused licenses
Sample data should allow the evaluator to test the application immediately after setup.

Use fictional employee details and illustrative subscription costs.

Do not use actual PayAssured employee details, credentials or confidential information.

10. Bonus Features (Optional)
The following features are optional and will be considered additional advantages during evaluation:

User authentication
Role-based access control
Asset assignment history
Subscription renewal history
CSV export
QR code generation for IT assets
Email reminders for upcoming renewals
Monthly technology budget configuration
Budget versus expense comparison
Subscription cost optimization recommendations
Automated API testing
Docker and Docker Compose setup
Swagger or OpenAPI documentation
Live application deployment
Candidates should prioritize completing mandatory requirements before implementing bonus features.

Project Structure
Suggested project structure:

/frontend
/backend
/db
    schema.sql
    seed.sql
/screenshots
/tests
.env.example
.gitignore
README.md
Candidates may use an alternative folder structure if it is properly organized and documented.

11. Mandatory Documentation
The README.md file must include:

Project overview
Features implemented
Technology stack
Project structure
Prerequisites
Installation instructions
Database creation and configuration
Sample data setup instructions
Backend setup instructions
Frontend setup instructions
Environment variable configuration
API endpoint documentation
Business logic explanation
Known limitations, if any
Provide a .env.example file containing all required environment variable names.

Do not commit actual API keys, database passwords or sensitive credentials to the GitHub repository.

12. Screenshots
Include 4–6 UI screenshots inside a folder named screenshots.

Mandatory screenshots:

Technology Management Dashboard
IT Asset List Page
IT Asset Detail Page
Subscription List Page
Subscription Detail Page
Screenshots should clearly demonstrate the implemented functionality.

13. Evaluation Criteria
Evaluation Criteria	Weightage
Functional Requirements	25%
Backend Architecture and API Design	20%
Database Design and Data Integrity	15%
Frontend Design and User Experience	15%
Business Logic and Calculations	10%
Code Quality and Maintainability	10%
Documentation and Ease of Setup	5%
Total	100%
Bonus features may be considered separately during the final evaluation.

14. Important Instructions
The application must use a real relational database.
Frontend and backend must communicate through REST APIs.
Dashboard values must be dynamically calculated.
All monetary calculations must be accurate.
The code should be modular, readable and maintainable.
External paid APIs are not required for this assignment.
Candidates may use AI-assisted development tools.
Candidates must understand and be able to explain the code they submit.
Candidates may be asked to implement additional features or modify their existing code during the technical interview.
Any incomplete functionality must be clearly documented in the README.
We value technical understanding, problem-solving ability and implementation quality over unnecessary complexity.

15. Submission Guidelines
Push the complete project to a public GitHub repository.
Include frontend, backend and database files.
Add all mandatory UI screenshots inside the screenshots folder.
Ensure the project setup is clearly explained in the README.
Ensure no sensitive credentials are included in the repository.
Submit the GitHub repository link before the deadline.
Include the live application URL if deployed.
Submission Format
Candidate Name:
Email Address:
Phone Number:
GitHub Repository Link:
Live Application URL (Optional):
Final Submission Deadline
05:00 PM on 16th DEC 2026 (IST)

Late submissions may not be considered.

About PayAssured
PayAssured Credit Services Private Limited is a technology-enabled B2B credit and financial services company.

Our engineering team works on real-world business challenges involving artificial intelligence, automation, financial technology, internal enterprise applications, data analytics, API integrations and scalable software infrastructure.

This assignment is designed to evaluate your ability to develop practical, reliable and maintainable software solutions for real-world business requirements.

We look forward to reviewing your submission.

Engineering & Technology Team

PayAssured Credit Services Private Limited