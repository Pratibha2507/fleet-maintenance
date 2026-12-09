# AI Prompts and Assistance

I used Claude (Anthropic's AI assistant) at different stages of this project as a development support tool.I used it mainly to understand technical concepts, resolve errors, improve specific modules and get guidance whenever I faced difficulties.

I worked on implementing the suggested solutions, integrating different components, running the application, testing functionality and making changes according to the project requirements. I also reviewed the generated code and asked follow-up questions whenever I needed clarification.

## 1. Project Understanding and Initial Setup

### Prompt
I shared the project brief and asked Claude to help me understand its requirements, identify the main modules and suggest a suitable technology stack. I also requested a phase-wise development roadmap to help me organize the work.

### Assistance Received
Claude helped break down the requirements into smaller tasks, suggested React, Node.js, Express and PostgreSQL, and provided guidance for setting up the development environment.

### My Contribution
I reviewed the proposed structure, created the project folders, configured the development environment and worked through the setup instructions. I also asked additional questions to understand folder organization, terminal commands and dependencies before proceeding.

## 2. Database Design and Backend Development

### Prompt
I discussed the database requirements and asked for guidance on structuring the tables, defining relationships and implementing the backend functionality. I worked on individual modules, including authentication, vehicle management, service records, technician assignments, search, alerts and CSV import.

### Assistance Received
Claude provided suggestions for database schemas, SQL constraints, Express API structures and validation logic. It also helped identify possible issues in the implementation.

### My Contribution
I reviewed the database structure against the project brief, implemented and tested the backend modules, and made corrections wherever the initial functionality did not fully satisfy the requirements.

During testing, I identified certain missing conditions, including technician permissions for starting and completing service records, technician assignment during booking, sorting records by their latest update and automatically generating due-service records. I worked on incorporating these changes into the backend logic and updating the relevant documentation.

## 3. Frontend Development and Integration

### Prompt
I asked for suggestions on organizing the React frontend and connecting the different pages with the backend. I discussed the login interface, dashboard, vehicle management, service records, alerts and CSV import pages.

### Assistance Received
Claude helped with component structure, Tailwind CSS styling, chart integration, filters, pagination and frontend-backend communication.

### My Contribution
I worked on integrating the frontend components, connecting API endpoints and checking whether the pages displayed the correct information. I also tested navigation and user interactions.

During testing, I noticed that only the registration number on the vehicle page was clickable instead of the complete vehicle card. I made the necessary changes and checked the functionality again. I also resolved setup-related mistakes and corrected command execution issues during development.

## 4. Testing, Improvements and Project Prioritization

### Prompt
As the project became more complex, I asked Claude for help identifying the remaining tasks, understanding implementation difficulties and prioritizing features before the deadline.

### Assistance Received
Claude helped organize the remaining development work, identify incomplete modules and suggest a practical order for completing the essential features.

### My Contribution
I reviewed the remaining requirements and prioritized the core functionality. Based on the available development time, I decided to leave out the forecast feature and other additional ideas so that I could focus on completing and testing the main project modules.

## 5. Areas Where I Needed More Assistance

I needed more guidance with database triggers, backend authorization logic, API integration and deployment-related configuration. I gradually became more familiar with these areas by reviewing the code, testing different scenarios and understanding the errors encountered during development.